<?php
declare(strict_types=1);
require_once __DIR__ . '/_common.php';

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$ip = get_client_ip();

if ($method === 'GET') {
    if (!empty($_GET['verify_token']) && is_string($_GET['verify_token'])) {
        $origin = get_public_origin();
        send_security_headers();
        header('Location: ' . $origin . '/?verify_token=' . rawurlencode($_GET['verify_token']), true, 302);
        exit;
    }

    if (!empty($_GET['reset_token']) && is_string($_GET['reset_token'])) {
        $origin = get_public_origin();
        send_security_headers();
        header('Location: ' . $origin . '/?reset_token=' . rawurlencode($_GET['reset_token']), true, 302);
        exit;
    }

    $googleClientId = get_google_client_id_php();
    $session = extract_authenticated_user();
    if ($session === null) {
        $resp = ['authenticated' => false];
        if ($googleClientId !== '') {
            $resp['googleClientId'] = $googleClientId;
        }
        send_json(200, $resp);
    }
    $store = read_store_readonly();
    $account = $store['accountsById'][$session['userId']] ?? null;
    if (!is_array($account) || ($account['emailVerified'] ?? false) !== true) {
        clear_session_cookie();
        $resp = ['authenticated' => false];
        if ($googleClientId !== '') {
            $resp['googleClientId'] = $googleClientId;
        }
        send_json(200, $resp);
    }
    $resp = [
        'authenticated' => true,
        'csrfToken' => $session['csrfSecret'],
        'account' => sanitize_account_public($account),
    ];
    if ($googleClientId !== '') {
        $resp['googleClientId'] = $googleClientId;
    }
    send_json(200, $resp);
}

if ($method === 'POST') {
    $body = read_json_body();
    $action = isset($body['action']) && is_string($body['action']) ? $body['action'] : 'login';

    if ($action === 'logout') {
        $session = extract_authenticated_user();
        $csrfCheck = verify_csrf_and_origin($session);
        if (empty($csrfCheck['ok'])) {
            send_json((int) $csrfCheck['status'], ['error' => $csrfCheck['error']]);
        }
        $cookieToken = get_session_cookie_token();
        if ($cookieToken !== null) {
            $hash = hash('sha256', $cookieToken);
            with_store_lock(static function (array $store, callable $writeStore) use ($hash): void {
                if (isset($store['sessionsByHash'][$hash])) {
                    unset($store['sessionsByHash'][$hash]);
                    $writeStore($store);
                }
            });
        }
        log_security_event('logout', 'ok', null, $session['userId'] ?? null);
        clear_session_cookie();
        send_json(200, ['ok' => true]);
    }

    $csrfPublic = verify_csrf_and_origin(null);
    if (empty($csrfPublic['ok'])) {
        send_json((int) $csrfPublic['status'], ['error' => $csrfPublic['error']]);
    }

    if ($action === 'google') {
        $clientId = get_google_client_id_php();
        if ($clientId === '') {
            send_json(503, ['error' => 'Google Sign-In is not configured on this server yet (missing GOOGLE_CLIENT_ID in api/config.php).']);
        }

        $rate = check_google_ip_rate_limit_php($ip);
        if (empty($rate['ok'])) {
            header('Retry-After: ' . (int) $rate['retryAfterSec']);
            send_json(429, ['error' => 'Too many sign-in attempts. Please wait ' . (int) $rate['retryAfterSec'] . 's before trying again.']);
        }

        $credential = isset($body['credential']) && is_string($body['credential']) ? $body['credential'] : '';
        $verified = verify_google_id_token_php($credential, $clientId);
        if (empty($verified['ok'])) {
            log_security_event('google_login_failed', (string) ($verified['error'] ?? 'invalid_token'));
            send_json((int) ($verified['status'] ?? 401), ['error' => $verified['error'] ?? 'Google sign-in failed.']);
        }

        $colorMode = ($body['colorMode'] ?? '') === 'light' ? 'light' : 'dark';
        $outcome = with_store_lock(static function (array $store, callable $writeStore) use ($verified, $colorMode): array {
            $account = null;
            foreach ($store['accountsById'] as $acc) {
                if (is_array($acc) && ($acc['googleSub'] ?? '') === $verified['sub']) {
                    $account = $acc;
                    break;
                }
            }

            if ($account === null) {
                $existingId = $store['emailToId'][$verified['email']] ?? null;
                if ($existingId !== null && isset($store['accountsById'][$existingId]) && is_array($store['accountsById'][$existingId])) {
                    $account = $store['accountsById'][$existingId];
                }
            }

            if (is_array($account)) {
                if (!empty($account['googleSub']) && $account['googleSub'] !== $verified['sub']) {
                    return ['ok' => false, 'status' => 403, 'error' => 'This email address is already linked to a different Google account.'];
                }

                $wasVerified = ($account['emailVerified'] ?? false) === true;
                if (!$wasVerified) {
                    $account['passwordHash'] = '';
                    $account['authProviders'] = ['google'];
                    $account['name'] = $verified['name'];
                    if (!empty($store['sessionsByHash']) && is_array($store['sessionsByHash'])) {
                        foreach ($store['sessionsByHash'] as $hash => $sess) {
                            if (is_array($sess) && ($sess['userId'] ?? '') === $account['id']) {
                                unset($store['sessionsByHash'][$hash]);
                            }
                        }
                    }
                    unset($account['pendingEmail'], $account['resetTokenHash'], $account['resetExpiresAt'], $account['resetSentAt']);
                } else {
                    $providers = isset($account['authProviders']) && is_array($account['authProviders']) ? $account['authProviders'] : [];
                    if (!empty($account['passwordHash']) && !in_array('password', $providers, true)) {
                        $providers[] = 'password';
                    }
                    if (!in_array('google', $providers, true)) {
                        $providers[] = 'google';
                    }
                    $account['authProviders'] = $providers;
                }

                $account['emailVerified'] = true;
                $account['googleSub'] = $verified['sub'];
                unset($account['verificationNonce'], $account['verificationTokenHash'], $account['verificationExpiresAt'], $account['verificationSentAt']);

                $store['accountsById'][$account['id']] = $account;
                $store['emailToId'][$account['email']] = $account['id'];
                $writeStore($store);
                return ['ok' => true, 'account' => $account, 'isNew' => false];
            }

            $newId = generate_uuid_v4();
            $prefs = DEFAULT_PREFERENCES;
            $prefs['colorMode'] = $colorMode;
            $newAccount = [
                'id' => $newId,
                'email' => $verified['email'],
                'emailVerified' => true,
                'googleSub' => $verified['sub'],
                'authProviders' => ['google'],
                'name' => $verified['name'],
                'passwordHash' => '',
                'createdAt' => gmdate('c'),
                'bio' => '',
                'examSessionLabel' => 'May/June 2027',
                'examTargetDate' => '2027-05-01',
                'targetSubjects' => ['9701', '9702', '9709', '9608'],
                'preferences' => $prefs,
            ];

            $store['accountsById'][$newId] = $newAccount;
            $store['emailToId'][$verified['email']] = $newId;
            $store['userData'][$newId] = new stdClass();
            $writeStore($store);
            return ['ok' => true, 'account' => $newAccount, 'isNew' => true];
        });

        if (empty($outcome['ok'])) {
            log_security_event('google_login_rejected', (string) ($outcome['error'] ?? 'rejected'), $verified['email']);
            send_json((int) ($outcome['status'] ?? 403), ['error' => $outcome['error'] ?? 'Google sign-in rejected.']);
        }

        $prevCookie = get_session_cookie_token();
        $sessionData = issue_session_token((string) $outcome['account']['id'], $prevCookie);
        set_session_cookie($sessionData['rawToken']);
        log_security_event(!empty($outcome['isNew']) ? 'google_register_created' : 'google_login_success', 'ok', (string) $outcome['account']['email'], (string) $outcome['account']['id']);

        send_json(200, [
            'authenticated' => true,
            'csrfToken' => $sessionData['csrfToken'],
            'account' => sanitize_account_public($outcome['account']),
        ]);
    }

    if ($action === 'verify_email') {
        $rawToken = isset($body['token']) && is_string($body['token']) ? trim($body['token']) : '';
        if ($rawToken === '' || strlen($rawToken) < 16) {
            log_security_event('verify_email_failed', 'malformed');
            send_json(400, ['error' => 'This verification link is invalid or has expired.']);
        }
        $candidateHash = hash('sha256', $rawToken);
        $now = time();

        $res = with_store_lock(static function (array $store, callable $writeStore) use ($candidateHash, $now): array {
            $foundAccount = null;
            foreach ($store['accountsById'] as $acc) {
                if (!is_array($acc) || empty($acc['verificationTokenHash'])) {
                    continue;
                }
                if (hash_equals((string) $acc['verificationTokenHash'], $candidateHash)) {
                    $foundAccount = $acc;
                    break;
                }
            }
            if ($foundAccount === null) {
                return ['ok' => false, 'status' => 400, 'reason' => 'invalid_token', 'error' => 'This verification link is invalid or has expired.'];
            }
            $exp = (int) ($foundAccount['verificationExpiresAt'] ?? 0);
            if ($exp < $now) {
                unset($foundAccount['verificationTokenHash'], $foundAccount['verificationExpiresAt']);
                $store['accountsById'][$foundAccount['id']] = $foundAccount;
                $writeStore($store);
                return ['ok' => false, 'status' => 400, 'reason' => 'expired', 'userId' => $foundAccount['id'], 'error' => 'This verification link has expired. Request a new one.'];
            }

            $targetEmail = $foundAccount['pendingEmail'] ?? $foundAccount['email'];
            if (!empty($foundAccount['pendingEmail']) && $foundAccount['pendingEmail'] === $targetEmail) {
                $collisionId = $store['emailToId'][$targetEmail] ?? null;
                if ($collisionId !== null && $collisionId !== $foundAccount['id']) {
                    return ['ok' => false, 'status' => 409, 'reason' => 'collision', 'error' => 'That email address was claimed by another account.'];
                }
                unset($store['emailToId'][$foundAccount['email']]);
                $foundAccount['email'] = $targetEmail;
                $store['emailToId'][$targetEmail] = $foundAccount['id'];
                unset($foundAccount['pendingEmail']);
            }

            $foundAccount['emailVerified'] = true;
            unset(
                $foundAccount['verificationNonce'],
                $foundAccount['verificationTokenHash'],
                $foundAccount['verificationExpiresAt'],
                $foundAccount['verificationSentAt']
            );
            $store['accountsById'][$foundAccount['id']] = $foundAccount;
            $writeStore($store);

            return ['ok' => true, 'account' => $foundAccount];
        });

        if (empty($res['ok'])) {
            log_security_event('verify_email_failed', (string) ($res['reason'] ?? 'failed'), null, $res['userId'] ?? null);
            send_json((int) ($res['status'] ?? 400), ['error' => $res['error'] ?? 'Verification failed.']);
        }

        $prevCookie = get_session_cookie_token();
        $sessionData = issue_session_token((string) $res['account']['id'], $prevCookie);
        set_session_cookie($sessionData['rawToken']);
        log_security_event('verify_email_success', 'verified', (string) $res['account']['email'], (string) $res['account']['id']);
        send_json(200, [
            'verified' => true,
            'authenticated' => true,
            'csrfToken' => $sessionData['csrfToken'],
            'account' => sanitize_account_public($res['account']),
        ]);
    }

    if ($action === 'resend_verification') {
        $email = normalize_email($body['email'] ?? '');
        if ($email === null) {
            send_json(400, ['error' => 'Enter a valid email address.']);
        }
        $rate = check_action_rate_limit('resend_verification', $ip, $email);
        if (empty($rate['ok'])) {
            header('Retry-After: ' . (int) $rate['retryAfterSec']);
            send_json(429, ['error' => 'Please wait ' . (int) $rate['retryAfterSec'] . 's before requesting another verification email.']);
        }

        $rawToken = base64url_encode(random_bytes(32));
        $tokenHash = hash('sha256', $rawToken);
        $expiresAt = time() + VERIFY_TOKEN_TTL_SEC;

        $prep = with_store_lock(static function (array $store, callable $writeStore) use ($email, $tokenHash, $expiresAt): ?array {
            $userId = $store['emailToId'][$email] ?? null;
            $targetEmail = $email;
            $isEmailChange = false;

            if ($userId === null) {
                foreach ($store['accountsById'] as $acc) {
                    if (is_array($acc) && ($acc['pendingEmail'] ?? '') === $email) {
                        $userId = $acc['id'];
                        $isEmailChange = true;
                        break;
                    }
                }
            }

            if ($userId === null || !isset($store['accountsById'][$userId])) {
                return null;
            }

            $account = $store['accountsById'][$userId];
            if (($account['emailVerified'] ?? false) === true && empty($account['pendingEmail'])) {
                return null;
            }

            if (!empty($account['pendingEmail'])) {
                $targetEmail = $account['pendingEmail'];
                $isEmailChange = true;
            }

            $account['verificationTokenHash'] = $tokenHash;
            $account['verificationExpiresAt'] = $expiresAt;
            $account['verificationSentAt'] = gmdate('c');
            unset($account['verificationNonce']);
            $store['accountsById'][$userId] = $account;
            $writeStore($store);

            return [
                'account' => $account,
                'targetEmail' => $targetEmail,
                'isEmailChange' => $isEmailChange,
            ];
        });

        if ($prep === null) {
            log_security_event('resend_verification_noop', 'generic_response', $email);
            send_json(200, [
                'ok' => true,
                'deliveryMode' => 'email',
                'message' => 'If an unverified account matches that email, a confirmation link has been sent.',
            ]);
        }

        $verifyUrl = get_public_origin() . '/?verify_token=' . rawurlencode($rawToken);
        $delivery = send_verification_email_php(
            (string) $prep['targetEmail'],
            (string) ($prep['account']['name'] ?? 'Student'),
            $verifyUrl,
            !empty($prep['isEmailChange'])
        );

        if (empty($delivery['ok'])) {
            send_json(502, ['error' => $delivery['error'] ?? 'Email delivery failed.']);
        }

        $resp = [
            'ok' => true,
            'deliveryMode' => $delivery['deliveryMode'],
            'message' => $delivery['deliveryMode'] === 'email'
                ? 'If an unverified account matches that email, a confirmation link has been sent.'
                : 'Verification link refreshed. Use the confirmation button below.',
        ];
        if ($delivery['deliveryMode'] === 'preview' && !empty($delivery['previewVerifyUrl'])) {
            $resp['previewVerifyUrl'] = $delivery['previewVerifyUrl'];
        }
        send_json(200, $resp);
    }

    if ($action === 'request_password_reset') {
        $email = normalize_email($body['email'] ?? '');
        if ($email === null) {
            send_json(400, ['error' => 'Enter a valid email address.']);
        }
        $rate = check_action_rate_limit('request_password_reset', $ip, $email);
        if (empty($rate['ok'])) {
            header('Retry-After: ' . (int) $rate['retryAfterSec']);
            send_json(429, ['error' => 'Please wait ' . (int) $rate['retryAfterSec'] . 's before requesting another reset link.']);
        }

        $rawToken = base64url_encode(random_bytes(32));
        $tokenHash = hash('sha256', $rawToken);
        $expiresAt = time() + RESET_TOKEN_TTL_SEC;

        $targetAccount = with_store_lock(static function (array $store, callable $writeStore) use ($email, $tokenHash, $expiresAt): ?array {
            $uid = $store['emailToId'][$email] ?? null;
            if ($uid === null || !isset($store['accountsById'][$uid])) {
                return null;
            }
            $acc = $store['accountsById'][$uid];
            if (($acc['emailVerified'] ?? false) !== true) {
                return null;
            }
            $acc['resetTokenHash'] = $tokenHash;
            $acc['resetExpiresAt'] = $expiresAt;
            $acc['resetSentAt'] = gmdate('c');
            $store['accountsById'][$uid] = $acc;
            $writeStore($store);
            return $acc;
        });

        if ($targetAccount !== null) {
            $resetUrl = get_public_origin() . '/?reset_token=' . rawurlencode($rawToken);
            $delivery = send_password_reset_email_php(
                (string) $targetAccount['email'],
                (string) ($targetAccount['name'] ?? 'Student'),
                $resetUrl
            );
            log_security_event(
                'password_reset_requested',
                !empty($delivery['ok']) ? (string) $delivery['deliveryMode'] : 'delivery_error',
                (string) $targetAccount['email'],
                (string) $targetAccount['id']
            );
        } else {
            log_security_event('password_reset_requested_unknown', 'generic_response', $email);
        }

        send_json(200, [
            'ok' => true,
            'message' => 'If an account exists for that email, a password reset link has been sent.',
        ]);
    }

    if ($action === 'reset_password') {
        $rawToken = isset($body['token']) && is_string($body['token']) ? trim($body['token']) : '';
        $newPassword = isset($body['newPassword']) && is_string($body['newPassword']) ? $body['newPassword'] : '';
        if ($rawToken === '' || strlen($rawToken) < 16) {
            send_json(400, ['error' => 'This password reset link is invalid or has expired.']);
        }
        $pwCheck = validate_new_password_php($newPassword);
        if (empty($pwCheck['ok'])) {
            send_json(400, ['error' => $pwCheck['error']]);
        }

        $candidateHash = hash('sha256', $rawToken);
        $nextHash = hash_password_value($newPassword);
        $now = time();

        $res = with_store_lock(static function (array $store, callable $writeStore) use ($candidateHash, $nextHash, $now): array {
            $foundAccount = null;
            foreach ($store['accountsById'] as $acc) {
                if (!is_array($acc) || empty($acc['resetTokenHash'])) {
                    continue;
                }
                if (hash_equals((string) $acc['resetTokenHash'], $candidateHash)) {
                    $foundAccount = $acc;
                    break;
                }
            }
            if ($foundAccount === null) {
                return ['ok' => false, 'status' => 400, 'reason' => 'invalid_token', 'error' => 'This password reset link is invalid or has expired.'];
            }
            $exp = (int) ($foundAccount['resetExpiresAt'] ?? 0);
            if ($exp < $now) {
                unset($foundAccount['resetTokenHash'], $foundAccount['resetExpiresAt'], $foundAccount['resetSentAt']);
                $store['accountsById'][$foundAccount['id']] = $foundAccount;
                $writeStore($store);
                return ['ok' => false, 'status' => 400, 'reason' => 'expired', 'userId' => $foundAccount['id'], 'error' => 'This password reset link has expired. Request a new one.'];
            }

            $foundAccount['passwordHash'] = $nextHash;
            unset($foundAccount['resetTokenHash'], $foundAccount['resetExpiresAt'], $foundAccount['resetSentAt']);
            $store['accountsById'][$foundAccount['id']] = $foundAccount;

            if (!empty($store['sessionsByHash']) && is_array($store['sessionsByHash'])) {
                foreach ($store['sessionsByHash'] as $hash => $sess) {
                    if (is_array($sess) && ($sess['userId'] ?? '') === $foundAccount['id']) {
                        unset($store['sessionsByHash'][$hash]);
                    }
                }
            }
            $writeStore($store);
            return ['ok' => true, 'account' => $foundAccount];
        });

        if (empty($res['ok'])) {
            log_security_event('password_reset_failed', (string) ($res['reason'] ?? 'failed'), null, $res['userId'] ?? null);
            send_json((int) ($res['status'] ?? 400), ['error' => $res['error'] ?? 'Could not reset password.']);
        }

        clear_session_cookie();
        log_security_event('password_reset_completed', 'sessions_revoked', (string) $res['account']['email'], (string) $res['account']['id']);
        send_json(200, ['ok' => true, 'message' => 'Password updated. Please sign in with your new password.']);
    }

    if ($action === 'register') {
        $email = normalize_email($body['email'] ?? '');
        if ($email === null) {
            send_json(400, ['error' => 'Please enter a valid email address.']);
        }
        $name = isset($body['name']) && is_string($body['name']) ? substr(trim($body['name']), 0, 80) : '';
        if (strlen($name) < 2) {
            send_json(400, ['error' => 'Display name must be at least 2 characters.']);
        }
        $password = isset($body['password']) && is_string($body['password']) ? $body['password'] : '';
        $pwCheck = validate_new_password_php($password);
        if (empty($pwCheck['ok'])) {
            send_json(400, ['error' => $pwCheck['error']]);
        }

        $rate = check_action_rate_limit('register', $ip, $email);
        if (empty($rate['ok'])) {
            log_security_event('register_rate_limited', 'blocked', $email);
            header('Retry-After: ' . (int) $rate['retryAfterSec']);
            send_json(429, ['error' => 'Too many requests. Please wait ' . (int) $rate['retryAfterSec'] . 's before trying again.']);
        }

        $colorMode = ($body['colorMode'] ?? '') === 'light' ? 'light' : 'dark';
        $id = generate_uuid_v4();
        $rawToken = base64url_encode(random_bytes(32));
        $tokenHash = hash('sha256', $rawToken);
        $expiresAt = time() + VERIFY_TOKEN_TTL_SEC;

        $prefs = DEFAULT_PREFERENCES;
        $prefs['colorMode'] = $colorMode;

        $record = [
            'id' => $id,
            'email' => $email,
            'emailVerified' => false,
            'verificationTokenHash' => $tokenHash,
            'verificationExpiresAt' => $expiresAt,
            'verificationSentAt' => gmdate('c'),
            'name' => $name,
            'passwordHash' => hash_password_value($password),
            'authProviders' => ['password'],
            'createdAt' => gmdate('c'),
            'bio' => '',
            'examSessionLabel' => 'May/June 2027',
            'examTargetDate' => '2027-05-01',
            'targetSubjects' => ['9701', '9702', '9709', '9608'],
            'preferences' => $prefs,
        ];

        $outcome = with_store_lock(static function (array $store, callable $writeStore) use ($email, $id, $record, $tokenHash, $expiresAt): array {
            $existingId = $store['emailToId'][$email] ?? null;
            if ($existingId !== null && isset($store['accountsById'][$existingId])) {
                $existingAcc = $store['accountsById'][$existingId];
                if (($existingAcc['emailVerified'] ?? false) === false && has_configured_email_provider_php()) {
                    $existingAcc['verificationTokenHash'] = $tokenHash;
                    $existingAcc['verificationExpiresAt'] = $expiresAt;
                    $existingAcc['verificationSentAt'] = gmdate('c');
                    $store['accountsById'][$existingId] = $existingAcc;
                    $writeStore($store);
                    return ['created' => false, 'resendExisting' => $existingAcc];
                }
                return ['created' => false, 'resendExisting' => null];
            }
            $store['accountsById'][$id] = $record;
            $store['emailToId'][$email] = $id;
            $store['userData'][$id] = new stdClass();
            $writeStore($store);
            return ['created' => true];
        });

        if (empty($outcome['created'])) {
            if (!empty($outcome['resendExisting'])) {
                $verifyUrl = get_public_origin() . '/?verify_token=' . rawurlencode($rawToken);
                $resendRes = send_verification_email_php(
                    (string) $outcome['resendExisting']['email'],
                    (string) ($outcome['resendExisting']['name'] ?? 'Student'),
                    $verifyUrl,
                    false
                );
                log_security_event(
                    'register_existing_resend',
                    !empty($resendRes['ok']) ? 'sent' : 'delivery_error',
                    $email,
                    (string) ($outcome['resendExisting']['id'] ?? '')
                );
            } else {
                log_security_event('register_existing_email', 'generic_response', $email);
            }
            send_json(201, [
                'verificationRequired' => true,
                'deliveryMode' => 'email',
                'email' => $email,
                'message' => 'Check your email — if this address is eligible, a confirmation link has been sent.',
            ]);
        }

        $verifyUrl = get_public_origin() . '/?verify_token=' . rawurlencode($rawToken);
        $delivery = send_verification_email_php($email, $name, $verifyUrl, false);

        if (empty($delivery['ok'])) {
            with_store_lock(static function (array $store, callable $writeStore) use ($email, $id): void {
                unset($store['emailToId'][$email], $store['accountsById'][$id], $store['userData'][$id]);
                $writeStore($store);
            });
            send_json(502, ['error' => $delivery['error'] ?? 'Could not send verification email.']);
        }

        log_security_event('register_created', (string) $delivery['deliveryMode'], $email, $id);

        $resp = [
            'verificationRequired' => true,
            'deliveryMode' => $delivery['deliveryMode'],
            'email' => $email,
            'message' => $delivery['deliveryMode'] === 'email'
                ? 'Check your email — if this address is eligible, a confirmation link has been sent.'
                : 'Account created. Configure your email provider in api/config.php to send inbox emails, or click Confirm Email Address below.',
        ];
        if ($delivery['deliveryMode'] === 'preview' && !empty($delivery['previewVerifyUrl'])) {
            $resp['previewVerifyUrl'] = $delivery['previewVerifyUrl'];
        }
        send_json(201, $resp);
    }

    // Default: login
    $email = normalize_email($body['email'] ?? '');
    $password = isset($body['password']) && is_string($body['password']) ? $body['password'] : '';
    if ($email === null || $password === '') {
        send_json(400, ['error' => 'Enter both email and password.']);
    }

    $now = time();
    $ipKey = 'login_ip:' . hash('sha256', $ip);
    $emailKey = 'login_em:' . hash('sha256', $email);
    $challengeId = isset($body['challengeId']) && is_string($body['challengeId']) ? trim($body['challengeId']) : '';
    $challengeAnswer = isset($body['challengeAnswer']) && is_string($body['challengeAnswer']) ? trim($body['challengeAnswer']) : '';

    $preCheck = with_store_lock(static function (array $store, callable $writeStore) use ($now, $ipKey, $emailKey, $challengeId, $challengeAnswer): array {
        $rateLimits = prune_rate_buckets($store['rateLimits'] ?? [], $now);
        $ipB = $rateLimits[$ipKey] ?? ['count' => 0, 'windowStart' => $now, 'failures' => 0, 'lockedUntil' => 0];
        $emB = $rateLimits[$emailKey] ?? ['count' => 0, 'windowStart' => $now, 'failures' => 0, 'lockedUntil' => 0];

        if (($now - (int) $ipB['windowStart']) > RATE_WINDOW_SEC) {
            $ipB['count'] = 0;
            $ipB['windowStart'] = $now;
        }
        if (($now - (int) $emB['windowStart']) > RATE_WINDOW_SEC) {
            $emB['count'] = 0;
            $emB['windowStart'] = $now;
        }

        $lockedUntil = max((int) $ipB['lockedUntil'], (int) $emB['lockedUntil']);
        if ($lockedUntil > $now) {
            return ['blocked' => true, 'retryAfterSec' => max(1, $lockedUntil - $now)];
        }

        if ((int) $ipB['failures'] >= 3 || (int) $emB['failures'] >= 3) {
            $ch = $challengeId !== '' ? ($store['challenges'][$challengeId] ?? null) : null;
            $validChallenge = is_array($ch)
                && (int) ($ch['exp'] ?? 0) >= $now
                && $challengeAnswer !== ''
                && hash_equals((string) ($ch['answerHash'] ?? ''), hash('sha256', $challengeAnswer));

            if (!$validChallenge) {
                $nextChallenge = create_step_up_challenge_in_store($store, $now);
                $store['rateLimits'] = $rateLimits;
                $writeStore($store);
                return ['challengeRequired' => true, 'challenge' => $nextChallenge];
            }
            unset($store['challenges'][$challengeId]);
            $writeStore($store);
        }

        return ['ok' => true, 'store' => $store];
    });

    if (!empty($preCheck['blocked'])) {
        $waitSec = (int) $preCheck['retryAfterSec'];
        log_security_event('login_backoff_blocked', 'rate_limited', $email);
        header('Retry-After: ' . $waitSec);
        send_json(429, ['error' => 'Too many failed sign-in attempts. Please wait ' . $waitSec . 's before trying again.']);
    }

    if (!empty($preCheck['challengeRequired'])) {
        log_security_event('login_stepup_required', 'challenge_issued', $email);
        send_json(429, [
            'error' => 'Complete the verification challenge below to continue.',
            'challenge' => $preCheck['challenge'],
        ]);
    }

    $storeSnapshot = $preCheck['store'];
    $userId = $storeSnapshot['emailToId'][$email] ?? null;
    $account = ($userId !== null && isset($storeSnapshot['accountsById'][$userId])) ? $storeSnapshot['accountsById'][$userId] : null;

    if (is_array($account) && !empty($account['passwordHash'])) {
        $validPassword = verify_password_value($password, (string) $account['passwordHash']);
    } else {
        verify_dummy_password($password);
        $validPassword = false;
    }

    $isVerified = is_array($account) && (($account['emailVerified'] ?? false) === true);

    if (!is_array($account) || !$validPassword || !$isVerified) {
        $failState = with_store_lock(static function (array $store, callable $writeStore) use ($now, $ipKey, $emailKey): array {
            $rateLimits = prune_rate_buckets($store['rateLimits'] ?? [], $now);
            $ipB = $rateLimits[$ipKey] ?? ['count' => 0, 'windowStart' => $now, 'failures' => 0, 'lockedUntil' => 0];
            $emB = $rateLimits[$emailKey] ?? ['count' => 0, 'windowStart' => $now, 'failures' => 0, 'lockedUntil' => 0];

            $ipB['count'] = (int) $ipB['count'] + 1;
            $ipB['failures'] = (int) $ipB['failures'] + 1;
            $emB['count'] = (int) $emB['count'] + 1;
            $emB['failures'] = (int) $emB['failures'] + 1;

            if ($emB['failures'] >= 3) {
                $delaySec = min(60, 2 * (1 << ($emB['failures'] - 3)));
                $emB['lockedUntil'] = $now + $delaySec;
            }
            if ($ipB['failures'] >= 5) {
                $ipDelaySec = min(60, 2 * (1 << ($ipB['failures'] - 5)));
                $ipB['lockedUntil'] = max((int) $ipB['lockedUntil'], $now + $ipDelaySec);
            }

            $rateLimits[$ipKey] = $ipB;
            $rateLimits[$emailKey] = $emB;
            $store['rateLimits'] = $rateLimits;

            $nextChallenge = null;
            if ($ipB['failures'] >= 3 || $emB['failures'] >= 3) {
                $nextChallenge = create_step_up_challenge_in_store($store, $now);
            }
            $writeStore($store);
            return ['nextChallenge' => $nextChallenge];
        });

        $reason = !is_array($account) ? 'unknown_email' : (!$validPassword ? 'bad_password' : 'unverified');
        log_security_event('login_failed', $reason, $email, is_array($account) ? (string) $account['id'] : null);

        $errResp = ['error' => 'Invalid email or password.'];
        if (!empty($failState['nextChallenge'])) {
            $errResp['challenge'] = $failState['nextChallenge'];
        }
        send_json(401, $errResp);
    }

    with_store_lock(static function (array $store, callable $writeStore) use ($now, $ipKey, $emailKey): void {
        $rateLimits = prune_rate_buckets($store['rateLimits'] ?? [], $now);
        unset($rateLimits[$ipKey], $rateLimits[$emailKey]);
        $store['rateLimits'] = $rateLimits;
        $writeStore($store);
    });

    $prevCookie = get_session_cookie_token();
    $sessionData = issue_session_token((string) $account['id'], $prevCookie);
    set_session_cookie($sessionData['rawToken']);
    log_security_event('login_success', 'ok', (string) $account['email'], (string) $account['id']);

    send_json(200, [
        'authenticated' => true,
        'csrfToken' => $sessionData['csrfToken'],
        'account' => sanitize_account_public($account),
    ]);
}

send_json(405, ['error' => 'Method not allowed.']);
