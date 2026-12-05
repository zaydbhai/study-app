<?php
declare(strict_types=1);
require_once __DIR__ . '/_common.php';

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

if ($method === 'GET') {
    if (!empty($_GET['verify_token']) && is_string($_GET['verify_token'])) {
        $origin = get_public_origin();
        header('Location: ' . $origin . '/?verify_token=' . rawurlencode($_GET['verify_token']), true, 302);
        exit;
    }

    $session = extract_bearer_user();
    if ($session === null) {
        send_json(200, ['authenticated' => false]);
    }
    $store = read_store_readonly();
    $account = $store['accountsById'][$session['userId']] ?? null;
    if (!is_array($account)) {
        send_json(200, ['authenticated' => false]);
    }
    send_json(200, [
        'authenticated' => true,
        'account' => sanitize_account_public($account),
    ]);
}

if ($method === 'POST') {
    $body = read_json_body();
    $action = isset($body['action']) && is_string($body['action']) ? $body['action'] : 'login';

    if ($action === 'logout') {
        $token = get_bearer_token();
        if ($token !== null) {
            $hash = hash('sha256', $token);
            with_store_lock(static function (array $store, callable $writeStore) use ($hash): void {
                if (isset($store['sessionsByHash'][$hash])) {
                    unset($store['sessionsByHash'][$hash]);
                    $writeStore($store);
                }
            });
        }
        send_json(200, ['ok' => true]);
    }

    if ($action === 'verify_email') {
        $rawToken = isset($body['token']) && is_string($body['token']) ? trim($body['token']) : '';
        if ($rawToken === '') {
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
                return ['ok' => false, 'status' => 400, 'error' => 'This verification link is invalid or has expired.'];
            }
            $exp = (int) ($foundAccount['verificationExpiresAt'] ?? 0);
            if ($exp < $now) {
                return ['ok' => false, 'status' => 400, 'error' => 'This verification link has expired. Request a new one.'];
            }

            $targetEmail = $foundAccount['pendingEmail'] ?? $foundAccount['email'];
            if (!empty($foundAccount['pendingEmail']) && $foundAccount['pendingEmail'] === $targetEmail) {
                $collisionId = $store['emailToId'][$targetEmail] ?? null;
                if ($collisionId !== null && $collisionId !== $foundAccount['id']) {
                    return ['ok' => false, 'status' => 409, 'error' => 'That email address was claimed by another account.'];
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
            send_json((int) ($res['status'] ?? 400), ['error' => $res['error'] ?? 'Verification failed.']);
        }

        $sessionToken = issue_session_token((string) $res['account']['id']);
        send_json(200, [
            'verified' => true,
            'token' => $sessionToken,
            'account' => sanitize_account_public($res['account']),
        ]);
    }

    if ($action === 'resend_verification') {
        $email = normalize_email($body['email'] ?? '');
        if ($email === null) {
            send_json(400, ['error' => 'Enter a valid email address.']);
        }
        $rawToken = base64url_encode(random_bytes(32));
        $tokenHash = hash('sha256', $rawToken);
        $expiresAt = time() + VERIFY_TOKEN_TTL_SEC;

        $prep = with_store_lock(static function (array $store, callable $writeStore) use ($email, $tokenHash, $expiresAt): array {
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
                return ['ok' => false, 'status' => 404, 'error' => 'No account found with that email.'];
            }

            $account = $store['accountsById'][$userId];
            if (($account['emailVerified'] ?? true) !== false && empty($account['pendingEmail'])) {
                return ['ok' => false, 'status' => 400, 'error' => 'This email address is already verified.'];
            }

            if (!empty($account['pendingEmail'])) {
                $targetEmail = $account['pendingEmail'];
                $isEmailChange = true;
            }

            if (!empty($account['verificationSentAt'])) {
                $sentTs = strtotime((string) $account['verificationSentAt']);
                if ($sentTs !== false && (time() - $sentTs) < RESEND_COOLDOWN_SEC) {
                    $waitSec = RESEND_COOLDOWN_SEC - (time() - $sentTs);
                    return [
                        'ok' => false,
                        'status' => 429,
                        'error' => 'Please wait ' . $waitSec . 's before requesting another verification email.',
                    ];
                }
            }

            $account['verificationTokenHash'] = $tokenHash;
            $account['verificationExpiresAt'] = $expiresAt;
            $account['verificationSentAt'] = gmdate('c');
            $store['accountsById'][$userId] = $account;
            $writeStore($store);

            return [
                'ok' => true,
                'account' => $account,
                'targetEmail' => $targetEmail,
                'isEmailChange' => $isEmailChange,
            ];
        });

        if (empty($prep['ok'])) {
            send_json((int) ($prep['status'] ?? 400), ['error' => $prep['error'] ?? 'Could not resend verification.']);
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
            'email' => $prep['targetEmail'],
            'deliveryMode' => $delivery['deliveryMode'],
            'message' => $delivery['deliveryMode'] === 'email'
                ? 'A fresh confirmation email has been sent to ' . $prep['targetEmail'] . '.'
                : 'Email provider is not configured on this server yet. Use the confirmation button below.',
        ];
        if ($delivery['deliveryMode'] === 'preview' && !empty($delivery['previewVerifyUrl'])) {
            $resp['previewVerifyUrl'] = $delivery['previewVerifyUrl'];
        }
        send_json(200, $resp);
    }

    if ($action === 'register') {
        $email = normalize_email($body['email'] ?? '');
        if ($email === null) {
            send_json(400, ['error' => 'Please enter a valid email address.']);
        }
        $password = isset($body['password']) && is_string($body['password']) ? $body['password'] : '';
        if (strlen($password) < 6 || strlen($password) > 128) {
            send_json(400, ['error' => 'Password must be between 6 and 128 characters.']);
        }
        $name = isset($body['name']) && is_string($body['name']) ? substr(trim($body['name']), 0, 80) : '';
        if (strlen($name) < 2) {
            send_json(400, ['error' => 'Display name must be at least 2 characters.']);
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
            'createdAt' => gmdate('c'),
            'bio' => '',
            'examSessionLabel' => 'May/June 2027',
            'examTargetDate' => '2027-05-01',
            'targetSubjects' => ['9701', '9702', '9709', '9608'],
            'preferences' => $prefs,
        ];

        $created = with_store_lock(static function (array $store, callable $writeStore) use ($email, $id, $record): bool {
            if (isset($store['emailToId'][$email])) {
                return false;
            }
            $store['accountsById'][$id] = $record;
            $store['emailToId'][$email] = $id;
            $store['userData'][$id] = new stdClass();
            $writeStore($store);
            return true;
        });

        if (!$created) {
            send_json(409, ['error' => 'An account with this email already exists.']);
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

        $resp = [
            'verificationRequired' => true,
            'deliveryMode' => $delivery['deliveryMode'],
            'email' => $email,
            'message' => $delivery['deliveryMode'] === 'email'
                ? 'Verification email sent to ' . $email . '. Click the button inside your email to activate your account.'
                : 'Account created. Configure your server email settings to send inbox emails, or click Confirm Email Address below.',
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

    $store = read_store_readonly();
    $userId = $store['emailToId'][$email] ?? null;
    if ($userId === null || !isset($store['accountsById'][$userId])) {
        send_json(401, ['error' => 'Invalid email or password.']);
    }

    $account = $store['accountsById'][$userId];
    if (!verify_password_value($password, (string) ($account['passwordHash'] ?? ''))) {
        send_json(401, ['error' => 'Invalid email or password.']);
    }

    if (($account['emailVerified'] ?? true) === false) {
        send_json(403, [
            'error' => 'Please confirm your email address using the verification button sent to your inbox.',
            'needsVerification' => true,
            'email' => $account['email'],
        ]);
    }

    $token = issue_session_token((string) $account['id']);
    send_json(200, [
        'token' => $token,
        'account' => sanitize_account_public($account),
    ]);
}

send_json(405, ['error' => 'Method not allowed.']);
