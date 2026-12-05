<?php
declare(strict_types=1);
require_once __DIR__ . '/_common.php';

$session = extract_bearer_user();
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

if ($method === 'PATCH') {
    $body = read_json_body();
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

        if (isset($body['newPassword']) && is_string($body['newPassword']) && $body['newPassword'] !== '') {
            $currentPassword = isset($body['currentPassword']) && is_string($body['currentPassword']) ? $body['currentPassword'] : '';
            if (!verify_password_value($currentPassword, (string) ($account['passwordHash'] ?? ''))) {
                return ['error' => 'Current password is incorrect.', 'status' => 403];
            }
            if (strlen($body['newPassword']) < 6 || strlen($body['newPassword']) > 128) {
                return ['error' => 'New password must be 6-128 characters.', 'status' => 400];
            }
            $account['passwordHash'] = hash_password_value($body['newPassword']);
        }

        $store['accountsById'][$account['id']] = $account;
        $writeStore($store);

        return [
            'ok' => true,
            'account' => $account,
            'pendingEmailTarget' => $pendingEmailTarget,
        ];
    });

    if (empty($result['ok'])) {
        send_json((int) ($result['status'] ?? 400), ['error' => $result['error'] ?? 'Update failed.']);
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
            send_json(502, [
                'error' => $delivery['error'] ?? 'Could not deliver confirmation email.',
                'account' => $publicAccount,
            ]);
        }
        $resp = [
            'account' => $publicAccount,
            'emailChangePending' => true,
            'deliveryMode' => $delivery['deliveryMode'],
        ];
        if ($delivery['deliveryMode'] === 'preview' && !empty($delivery['previewVerifyUrl'])) {
            $resp['previewVerifyUrl'] = $delivery['previewVerifyUrl'];
        }
        send_json(200, $resp);
    }

    send_json(200, ['account' => $publicAccount]);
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

    $outcome = with_store_lock(static function (array $store, callable $writeStore) use ($session, $password): ?array {
        $account = $store['accountsById'][$session['userId']] ?? null;
        if (!is_array($account)) {
            return ['error' => 'Account not found.', 'status' => 401];
        }
        if (!verify_password_value($password, (string) ($account['passwordHash'] ?? ''))) {
            return ['error' => 'Password confirmation failed. Account was not deleted.', 'status' => 403];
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
        return null;
    });

    if ($outcome !== null) {
        send_json((int) $outcome['status'], ['error' => $outcome['error']]);
    }

    send_json(200, ['deleted' => true]);
}

send_json(405, ['error' => 'Method not allowed.']);
