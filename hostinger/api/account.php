<?php
declare(strict_types=1);
require_once __DIR__ . '/_common.php';

$session = extract_authenticated_user();
if ($session === null) {
    send_json(401, ['error' => 'Authentication required.']);
}

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$allowedSubjects = ['9701', '9702', '9709', '9608', '9618'];

if ($method === 'GET') {
    $store = read_store_readonly();
    $account = $store['accountsById'][$session['userId']] ?? null;
    if (!is_array($account)) {
        send_json(401, ['error' => 'Account not found.']);
    }
    send_json(200, ['account' => sanitize_account_public($account)]);
}

$csrfCheck = verify_csrf_and_origin($session);
if (empty($csrfCheck['ok'])) {
    send_json((int) $csrfCheck['status'], ['error' => $csrfCheck['error']]);
}

if ($method === 'PATCH') {
    $body = read_json_body();
    if (isset($body['newPassword']) && is_string($body['newPassword']) && $body['newPassword'] !== '') {
        $pwCheck = validate_new_password_php($body['newPassword']);
        if (empty($pwCheck['ok'])) {
            send_json(400, ['error' => $pwCheck['error']]);
        }
    }

    $rawVerifyToken = null;
    $tokenHash = null;
    $expiresAt = time() + VERIFY_TOKEN_TTL_SEC;

    $result = with_store_lock(static function (array $store, callable $writeStore) use (
        $session,
        $body,
        $allowedSubjects,
        &$rawVerifyToken,
        &$tokenHash,
        $expiresAt
    ): array {
        $account = $store['accountsById'][$session['userId']] ?? null;
        if (!is_array($account)) {
            return ['error' => 'Account not found.', 'status' => 401];
        }

        if (isset($body['name']) && is_string($body['name'])) {
            $cleanName = substr(trim($body['name']), 0, 80);
            if (strlen($cleanName) < 2) {
                return ['error' => 'Display name must be at least 2 characters.', 'status' => 400];
            }
            $account['name'] = $cleanName;
        }

        $pendingEmailTarget = null;
        if (isset($body['email']) && is_string($body['email'])) {
            $nextEmail = normalize_email($body['email']);
            if ($nextEmail === null) {
                return ['error' => 'Enter a valid email address.', 'status' => 400];
            }
            if ($nextEmail !== ($account['email'] ?? '')) {
                $existingId = $store['emailToId'][$nextEmail] ?? null;
                if ($existingId !== null && $existingId !== $account['id']) {
                    return ['error' => 'That email address is already in use.', 'status' => 409];
                }
                $rawVerifyToken = base64url_encode(random_bytes(32));
                $tokenHash = hash('sha256', $rawVerifyToken);
                $account['pendingEmail'] = $nextEmail;
                $account['verificationTokenHash'] = $tokenHash;
                $account['verificationExpiresAt'] = $expiresAt;
                $account['verificationSentAt'] = gmdate('c');
                $pendingEmailTarget = $nextEmail;
            } else {
                unset($account['pendingEmail']);
            }
        }

        if (isset($body['bio']) && is_string($body['bio'])) {
            $account['bio'] = substr(trim($body['bio']), 0, 280);
        }

        if (isset($body['examSessionLabel']) && is_string($body['examSessionLabel'])) {
            $label = substr(trim($body['examSessionLabel']), 0, 60);
            if ($label !== '') {
                $account['examSessionLabel'] = $label;
            }
        }

        if (isset($body['examTargetDate']) && is_string($body['examTargetDate'])) {
            $dt = trim($body['examTargetDate']);
            if (preg_match('/^\d{4}-\d{2}-\d{2}$/', $dt) === 1) {
                $account['examTargetDate'] = $dt;
            }
        }

        if (isset($body['targetSubjects']) && is_array($body['targetSubjects'])) {
            $filtered = [];
            foreach ($body['targetSubjects'] as $s) {
                if (is_string($s) && in_array($s, $allowedSubjects, true) && !in_array($s, $filtered, true)) {
                    $filtered[] = $s;
                    if (count($filtered) >= 6) {
                        break;
                    }
                }
            }
            if (count($filtered) > 0) {
                $account['targetSubjects'] = $filtered;
            }
        }

        if (isset($body['preferences'])) {
            $account['preferences'] = sanitize_preferences($body['preferences'], $account['preferences'] ?? DEFAULT_PREFERENCES);
        }

        $passwordChanged = false;
        if (isset($body['newPassword']) && is_string($body['newPassword']) && $body['newPassword'] !== '') {
            if (!empty($account['passwordHash'])) {
                $currentPassword = isset($body['currentPassword']) && is_string($body['currentPassword']) ? $body['currentPassword'] : '';
                if (!verify_password_value($currentPassword, (string) $account['passwordHash'])) {
                    return ['error' => 'Current password is incorrect.', 'status' => 403];
                }
            }
            $account['passwordHash'] = hash_password_value($body['newPassword']);
            $providers = isset($account['authProviders']) && is_array($account['authProviders']) ? $account['authProviders'] : [];
            if (!in_array('password', $providers, true)) {
                $providers[] = 'password';
            }
            if (!empty($account['googleSub']) && !in_array('google', $providers, true)) {
                $providers[] = 'google';
            }
            $account['authProviders'] = $providers;
            $passwordChanged = true;
        }

        $store['accountsById'][$account['id']] = $account;
        $writeStore($store);

        return [
            'ok' => true,
            'account' => $account,
            'pendingEmailTarget' => $pendingEmailTarget,
            'passwordChanged' => $passwordChanged,
        ];
    });

    if (empty($result['ok'])) {
        send_json((int) ($result['status'] ?? 400), ['error' => $result['error'] ?? 'Update failed.']);
    }

    $rotatedCsrf = null;
    if (!empty($result['passwordChanged'])) {
        $uid = (string) $result['account']['id'];
        revoke_user_sessions($uid);
        $nextSess = issue_session_token($uid);
        set_session_cookie($nextSess['rawToken']);
        $rotatedCsrf = $nextSess['csrfToken'];
        log_security_event('password_changed', 'sessions_regenerated', (string) $result['account']['email'], $uid);
    }

    $publicAccount = sanitize_account_public($result['account']);
    if (!empty($result['pendingEmailTarget']) && $rawVerifyToken !== null) {
        $verifyUrl = get_public_origin() . '/?verify_token=' . rawurlencode($rawVerifyToken);
        $delivery = send_verification_email_php(
            (string) $result['pendingEmailTarget'],
            (string) ($result['account']['name'] ?? 'Student'),
            $verifyUrl,
            true
        );
        if (empty($delivery['ok'])) {
            $errBody = [
                'error' => $delivery['error'] ?? 'Could not deliver confirmation email.',
                'account' => $publicAccount,
            ];
            if ($rotatedCsrf !== null) {
                $errBody['csrfToken'] = $rotatedCsrf;
            }
            send_json(502, $errBody);
        }
        $resp = [
            'account' => $publicAccount,
            'emailChangePending' => true,
            'deliveryMode' => $delivery['deliveryMode'],
        ];
        if ($delivery['deliveryMode'] === 'preview' && !empty($delivery['previewVerifyUrl'])) {
            $resp['previewVerifyUrl'] = $delivery['previewVerifyUrl'];
        }
        if ($rotatedCsrf !== null) {
            $resp['csrfToken'] = $rotatedCsrf;
        }
        send_json(200, $resp);
    }

    $resp = ['account' => $publicAccount];
    if ($rotatedCsrf !== null) {
        $resp['csrfToken'] = $rotatedCsrf;
    }
    send_json(200, $resp);
}

if ($method === 'POST') {
    $body = read_json_body();
    if (($body['action'] ?? '') === 'clear_data') {
        with_store_lock(static function (array $store, callable $writeStore) use ($session): void {
            $store['userData'][$session['userId']] = new stdClass();
            $writeStore($store);
        });
        send_json(200, ['ok' => true]);
    }
    send_json(400, ['error' => 'Unsupported action.']);
}

if ($method === 'DELETE') {
    $body = read_json_body();
    $password = isset($body['password']) && is_string($body['password']) ? $body['password'] : '';
    $confirmEmail = isset($body['confirmEmail']) && is_string($body['confirmEmail']) ? $body['confirmEmail'] : '';

    $outcome = with_store_lock(static function (array $store, callable $writeStore) use ($session, $password, $confirmEmail): ?array {
        $account = $store['accountsById'][$session['userId']] ?? null;
        if (!is_array($account)) {
            return ['error' => 'Account not found.', 'status' => 401];
        }
        if (!empty($account['passwordHash'])) {
            if (!verify_password_value($password, (string) $account['passwordHash'])) {
                return ['error' => 'Password confirmation failed. Account was not deleted.', 'status' => 403];
            }
        } else {
            $normalizedConfirm = normalize_email($confirmEmail);
            if ($normalizedConfirm === null || $normalizedConfirm !== ($account['email'] ?? '')) {
                return ['error' => 'Type your exact account email to confirm permanent deletion.', 'status' => 403];
            }
        }
        $emailKey = (string) ($account['email'] ?? '');
        if ($emailKey !== '') {
            unset($store['emailToId'][$emailKey]);
        }
        unset($store['accountsById'][$session['userId']], $store['userData'][$session['userId']]);
        if (isset($store['sessionsByHash']) && is_array($store['sessionsByHash'])) {
            foreach ($store['sessionsByHash'] as $hash => $sess) {
                if (is_array($sess) && ($sess['userId'] ?? '') === $session['userId']) {
                    unset($store['sessionsByHash'][$hash]);
                }
            }
        }
        $writeStore($store);
        log_security_event('account_deleted', 'ok', $emailKey, (string) $session['userId']);
        return null;
    });

    if ($outcome !== null) {
        send_json((int) $outcome['status'], ['error' => $outcome['error']]);
    }

    clear_session_cookie();
    send_json(200, ['deleted' => true]);
}

send_json(405, ['error' => 'Method not allowed.']);
