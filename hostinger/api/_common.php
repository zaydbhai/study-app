<?php
declare(strict_types=1);

if (basename($_SERVER['SCRIPT_FILENAME'] ?? '') === '_common.php') {
    http_response_code(403);
    exit;
}

const PORTAL_STORE_REL = '/.data/portal-store-v2.json';
const VERIFY_TOKEN_TTL_SEC = 86400; // 24 hours
const SESSION_TTL_SEC = 604800;     // 7 days
const RESEND_COOLDOWN_SEC = 20;

const DEFAULT_PREFERENCES = [
    'colorMode' => 'dark',
    'accent' => 'forest',
    'density' => 'comfortable',
    'defaultTimerMinutes' => 75,
    'timerAlert' => true,
    'soundEnabled' => true,
];

function load_portal_config(): array
{
    static $cached = null;
    if (is_array($cached)) {
        return $cached;
    }
    $configFile = __DIR__ . '/config.php';
    $loaded = [];
    if (is_file($configFile)) {
        $res = include $configFile;
        if (is_array($res)) {
            $loaded = $res;
        }
    }
    $cached = $loaded;
    return $cached;
}

function get_config_value(string $key, $default = '')
{
    $envVal = getenv($key);
    if ($envVal !== false && $envVal !== '') {
        return $envVal;
    }
    if (isset($_ENV[$key]) && $_ENV[$key] !== '') {
        return $_ENV[$key];
    }
    if (isset($_SERVER[$key]) && $_SERVER[$key] !== '') {
        return $_SERVER[$key];
    }
    $cfg = load_portal_config();
    if (array_key_exists($key, $cfg) && $cfg[$key] !== '' && $cfg[$key] !== null) {
        return $cfg[$key];
    }
    return $default;
}

function send_json(int $status, $body): void
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($body, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    exit;
}

function read_json_body(): array
{
    $raw = file_get_contents('php://input', false, null, 0, 2 * 1024 * 1024);
    if (!is_string($raw) || trim($raw) === '') {
        return [];
    }
    $decoded = json_decode($raw, true);
    if (!is_array($decoded) || (count($decoded) > 0 && array_values($decoded) === $decoded)) {
        return [];
    }
    return $decoded;
}

function get_app_root(): string
{
    return dirname(__DIR__);
}

function get_store_dir(): string
{
    $dir = get_app_root() . '/.data';
    if (!is_dir($dir)) {
        mkdir($dir, 0750, true);
    }
    $htaccess = $dir . '/.htaccess';
    if (!is_file($htaccess)) {
        @file_put_contents(
            $htaccess,
            "<IfModule mod_authz_core.c>\nRequire all denied\n</IfModule>\n<IfModule !mod_authz_core.c>\nDeny from all\n</IfModule>\n"
        );
    }
    return $dir;
}

function empty_store(): array
{
    return [
        'accountsById' => [],
        'emailToId' => [],
        'userData' => [],
        'sessionsByHash' => [],
    ];
}

function normalize_store_shape(array $parsed): array
{
    return [
        'accountsById' => isset($parsed['accountsById']) && is_array($parsed['accountsById']) ? $parsed['accountsById'] : [],
        'emailToId' => isset($parsed['emailToId']) && is_array($parsed['emailToId']) ? $parsed['emailToId'] : [],
        'userData' => isset($parsed['userData']) && is_array($parsed['userData']) ? $parsed['userData'] : [],
        'sessionsByHash' => isset($parsed['sessionsByHash']) && is_array($parsed['sessionsByHash']) ? $parsed['sessionsByHash'] : [],
    ];
}

function with_store_lock(callable $task)
{
    $storeDir = get_store_dir();
    $filePath = $storeDir . '/portal-store-v2.json';
    $fp = fopen($filePath, 'c+');
    if ($fp === false) {
        send_json(500, ['error' => 'Could not open data store.']);
    }

    if (!flock($fp, LOCK_EX)) {
        fclose($fp);
        send_json(500, ['error' => 'Could not lock data store.']);
    }

    try {
        $raw = stream_get_contents($fp);
        $decoded = is_string($raw) && trim($raw) !== '' ? json_decode($raw, true) : null;
        $store = is_array($decoded) ? normalize_store_shape($decoded) : empty_store();

        $writeCallback = static function (array $nextStore) use ($fp): void {
            rewind($fp);
            ftruncate($fp, 0);
            fwrite($fp, json_encode($nextStore, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES));
            fflush($fp);
        };

        return $task($store, $writeCallback);
    } finally {
        flock($fp, LOCK_UN);
        fclose($fp);
    }
}

function read_store_readonly(): array
{
    return with_store_lock(static function (array $store) {
        return $store;
    });
}

function normalize_email($input): ?string
{
    if (!is_string($input)) {
        return null;
    }
    $trimmed = strtolower(trim($input));
    if ($trimmed === '' || strlen($trimmed) > 160 || filter_var($trimmed, FILTER_VALIDATE_EMAIL) === false) {
        return null;
    }
    return $trimmed;
}

function generate_uuid_v4(): string
{
    $data = random_bytes(16);
    $data[6] = chr((ord($data[6]) & 0x0f) | 0x40);
    $data[8] = chr((ord($data[8]) & 0x3f) | 0x80);
    return vsprintf('%s%s-%s-%s-%s-%s%s%s', str_split(bin2hex($data), 4));
}

function base64url_encode(string $bin): string
{
    return rtrim(strtr(base64_encode($bin), '+/', '-_'), '=');
}

function hash_password_value(string $password): string
{
    return password_hash($password, PASSWORD_DEFAULT);
}

function verify_password_value(string $password, string $stored): bool
{
    if ($stored === '' || $password === '') {
        return false;
    }
    if (strpos($stored, '$') === 0) {
        return password_verify($password, $stored);
    }
    return false;
}

function sanitize_account_public(array $account): array
{
    return [
        'id' => $account['id'] ?? '',
        'email' => $account['email'] ?? '',
        'pendingEmail' => $account['pendingEmail'] ?? null,
        'emailVerified' => ($account['emailVerified'] ?? true) !== false,
        'name' => $account['name'] ?? '',
        'createdAt' => $account['createdAt'] ?? gmdate('c'),
        'bio' => $account['bio'] ?? '',
        'examSessionLabel' => $account['examSessionLabel'] ?? 'May/June 2027',
        'examTargetDate' => $account['examTargetDate'] ?? '2027-05-01',
        'targetSubjects' => $account['targetSubjects'] ?? ['9701', '9702', '9709', '9608'],
        'preferences' => $account['preferences'] ?? DEFAULT_PREFERENCES,
    ];
}

function sanitize_preferences($input, array $current): array
{
    if (!is_array($input)) {
        return $current;
    }
    $colorMode = ($input['colorMode'] ?? '') === 'light' || ($input['colorMode'] ?? '') === 'dark'
        ? $input['colorMode']
        : ($current['colorMode'] ?? 'dark');

    $allowedAccents = ['forest', 'cobalt', 'ochre', 'crimson', 'plum'];
    $accent = in_array($input['accent'] ?? '', $allowedAccents, true)
        ? $input['accent']
        : ($current['accent'] ?? 'forest');

    $density = ($input['density'] ?? '') === 'compact' || ($input['density'] ?? '') === 'comfortable'
        ? $input['density']
        : ($current['density'] ?? 'comfortable');

    $timerRaw = $input['defaultTimerMinutes'] ?? ($current['defaultTimerMinutes'] ?? 75);
    $defaultTimerMinutes = (is_int($timerRaw) || is_float($timerRaw)) && $timerRaw >= 5 && $timerRaw <= 240
        ? (int) round((float) $timerRaw)
        : (int) ($current['defaultTimerMinutes'] ?? 75);

    $timerAlert = isset($input['timerAlert']) && is_bool($input['timerAlert'])
        ? $input['timerAlert']
        : (bool) ($current['timerAlert'] ?? true);

    $soundEnabled = isset($input['soundEnabled']) && is_bool($input['soundEnabled'])
        ? $input['soundEnabled']
        : (bool) ($current['soundEnabled'] ?? true);

    return [
        'colorMode' => $colorMode,
        'accent' => $accent,
        'density' => $density,
        'defaultTimerMinutes' => $defaultTimerMinutes,
        'timerAlert' => $timerAlert,
        'soundEnabled' => $soundEnabled,
    ];
}

function get_public_origin(): string
{
    $envUrl = trim((string) get_config_value('APP_URL', ''));
    if ($envUrl !== '' && $envUrl !== 'MY_APP_URL') {
        $parts = parse_url($envUrl);
        if (is_array($parts) && in_array($parts['scheme'] ?? '', ['http', 'https'], true) && !empty($parts['host'])) {
            $portPart = isset($parts['port']) ? ':' . $parts['port'] : '';
            return $parts['scheme'] . '://' . $parts['host'] . $portPart;
        }
    }

    $protoRaw = $_SERVER['HTTP_X_FORWARDED_PROTO'] ?? ((!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') ? 'https' : 'http');
    $proto = ($protoRaw === 'http' || $protoRaw === 'https') ? $protoRaw : 'https';

    $hostRaw = (string) ($_SERVER['HTTP_X_FORWARDED_HOST'] ?? $_SERVER['HTTP_HOST'] ?? '');
    $host = trim(explode(',', $hostRaw)[0]);
    if ($host !== '' && preg_match('/^[a-zA-Z0-9.-]+(:\d{1,5})?$/', $host) === 1) {
        $useProto = (strpos($host, 'localhost') === 0 || strpos($host, '127.0.0.1') === 0) ? 'http' : $proto;
        return $useProto . '://' . $host;
    }

    return 'http://localhost:3000';
}

function get_bearer_token(): ?string
{
    $header = $_SERVER['HTTP_AUTHORIZATION'] ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '';
    if ($header === '' && function_exists('apache_request_headers')) {
        $headers = apache_request_headers();
        if (is_array($headers)) {
            foreach ($headers as $k => $v) {
                if (strtolower((string) $k) === 'authorization') {
                    $header = (string) $v;
                    break;
                }
            }
        }
    }
    if (!is_string($header) || strpos($header, 'Bearer ') !== 0) {
        return null;
    }
    $token = trim(substr($header, 7));
    return $token !== '' ? $token : null;
}

function issue_session_token(string $userId): string
{
    $rawToken = base64url_encode(random_bytes(32));
    $hash = hash('sha256', $rawToken);
    $exp = time() + SESSION_TTL_SEC;

    with_store_lock(static function (array $store, callable $writeStore) use ($userId, $hash, $exp): void {
        $now = time();
        $sessions = $store['sessionsByHash'] ?? [];
        foreach ($sessions as $k => $sess) {
            if (!is_array($sess) || ($sess['exp'] ?? 0) < $now) {
                unset($sessions[$k]);
            }
        }
        $sessions[$hash] = [
            'userId' => $userId,
            'exp' => $exp,
        ];
        $store['sessionsByHash'] = $sessions;
        $writeStore($store);
    });

    return $rawToken;
}

function extract_bearer_user(): ?array
{
    $token = get_bearer_token();
    if ($token === null) {
        return null;
    }
    $hash = hash('sha256', $token);
    $store = read_store_readonly();
    $sess = $store['sessionsByHash'][$hash] ?? null;
    if (!is_array($sess)) {
        return null;
    }
    $uid = (string) ($sess['userId'] ?? '');
    $exp = (int) ($sess['exp'] ?? 0);
    if ($uid === '' || $exp < time() || !isset($store['accountsById'][$uid])) {
        return null;
    }
    return ['userId' => $uid];
}

function escape_html_text(string $value): string
{
    return htmlspecialchars($value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

function send_verification_email_php(string $to, string $recipientName, string $verifyUrl, bool $isEmailChange = false): array
{
    $safeName = escape_html_text($recipientName !== '' ? $recipientName : 'Student');
    $safeUrl = escape_html_text($verifyUrl);
    $cleanTo = str_replace(["\r", "\n"], '', trim($to));

    $subject = $isEmailChange
        ? 'Confirm your new email address - A-Level Study Hub'
        : 'Confirm your email address - A-Level Study Hub';
    $heading = $isEmailChange
        ? 'Confirm your new email address'
        : 'Verify your study account email';
    $bodyLine = $isEmailChange
        ? 'Click the button below to finish updating the email address on your A-Level Study Hub account.'
        : 'Click the button below to verify your email address and unlock your A-Level Study Hub workspace.';

    $html = '<!doctype html><html><body style="margin:0;padding:24px;background-color:#0D1015;color:#F5F5F4;font-family:-apple-system,BlinkMacSystemFont,\'Segoe UI\',Roboto,sans-serif;">'
        . '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background-color:#14171D;border:1px solid #292524;border-radius:12px;overflow:hidden;">'
        . '<tr><td style="padding:28px 32px;border-bottom:1px solid #292524;">'
        . '<p style="margin:0;font-size:11px;letter-spacing:0.14em;text-transform:uppercase;color:#A8A29E;">Cambridge AS &amp; A-Level Desk</p>'
        . '<h1 style="margin:8px 0 0;font-size:22px;line-height:1.3;color:#FAFAF9;">' . $heading . '</h1>'
        . '</td></tr>'
        . '<tr><td style="padding:28px 32px;">'
        . '<p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#E7E5E4;">Hi ' . $safeName . ',</p>'
        . '<p style="margin:0 0 24px;font-size:14px;line-height:1.6;color:#D6D3D1;">' . $bodyLine . '</p>'
        . '<table role="presentation" cellspacing="0" cellpadding="0"><tr><td style="border-radius:8px;background-color:#10B981;">'
        . '<a href="' . $safeUrl . '" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:12px 24px;font-size:14px;font-weight:700;color:#052E16;text-decoration:none;border-radius:8px;">Confirm Email Address</a>'
        . '</td></tr></table>'
        . '<p style="margin:24px 0 6px;font-size:12px;color:#A8A29E;">Or paste this confirmation link in your browser (expires in 24 hours):</p>'
        . '<p style="margin:0;font-size:12px;word-break:break-all;color:#34D399;"><a href="' . $safeUrl . '" style="color:#34D399;">' . $safeUrl . '</a></p>'
        . '</td></tr>'
        . '<tr><td style="padding:18px 32px;background-color:#0D1015;border-top:1px solid #292524;font-size:12px;color:#78716C;">If you did not request this email, you can safely ignore it.</td></tr>'
        . '</table></body></html>';

    $text = $heading . "\n\nHi " . ($recipientName !== '' ? $recipientName : 'Student') . ",\n\n" . $bodyLine . "\n\nConfirm here (expires in 24 hours): " . $verifyUrl . "\n";

    $resendKey = trim((string) get_config_value('RESEND_API_KEY', ''));
    $configuredFrom = str_replace(["\r", "\n"], '', trim((string) get_config_value('EMAIL_FROM', '')));

    if ($resendKey !== '' && function_exists('curl_init')) {
        $fromAddress = $configuredFrom !== '' ? $configuredFrom : 'A-Level Study Hub <onboarding@resend.dev>';
        $ch = curl_init('https://api.resend.com/emails');
        if ($ch !== false) {
            curl_setopt_array($ch, [
                CURLOPT_POST => true,
                CURLOPT_RETURNTRANSFER => true,
                CURLOPT_TIMEOUT => 15,
                CURLOPT_HTTPHEADER => [
                    'Authorization: Bearer ' . $resendKey,
                    'Content-Type: application/json',
                ],
                CURLOPT_POSTFIELDS => json_encode([
                    'from' => $fromAddress,
                    'to' => [$cleanTo],
                    'subject' => $subject,
                    'html' => $html,
                    'text' => $text,
                ]),
            ]);
            $resp = curl_exec($ch);
            $status = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
            curl_close($ch);

            if ($resp !== false && $status >= 200 && $status < 300) {
                return ['ok' => true, 'deliveryMode' => 'email'];
            }
            $errJson = is_string($resp) ? json_decode($resp, true) : null;
            $msg = is_array($errJson) && !empty($errJson['message'])
                ? (string) $errJson['message']
                : 'Email service returned HTTP ' . $status . '.';
            return ['ok' => false, 'error' => $msg];
        }
    }

    $enablePhpMail = get_config_value('ENABLE_PHP_MAIL', true);
    $mailAllowed = $enablePhpMail === true || $enablePhpMail === 'true' || $enablePhpMail === '1';
    $originHost = parse_url(get_public_origin(), PHP_URL_HOST) ?: '';
    $isLocal = $originHost === 'localhost' || $originHost === '127.0.0.1';

    if ($mailAllowed && !$isLocal && function_exists('mail') && $originHost !== '') {
        $safeHost = preg_replace('/[^a-zA-Z0-9.-]/', '', $originHost);
        $fromAddress = $configuredFrom !== '' ? $configuredFrom : 'A-Level Study Hub <noreply@' . $safeHost . '>';
        $headers = [
            'MIME-Version: 1.0',
            'Content-Type: text/html; charset=UTF-8',
            'From: ' . $fromAddress,
        ];
        if (@mail($cleanTo, $subject, $html, implode("\r\n", $headers))) {
            return ['ok' => true, 'deliveryMode' => 'email'];
        }
    }

    return [
        'ok' => true,
        'deliveryMode' => 'preview',
        'previewVerifyUrl' => $verifyUrl,
    ];
}

function resolve_safe_resource_file(string $requestedPath, array $allowedExtensions): array
{
    $clean = str_replace("\0", '', ltrim($requestedPath, '/\\'));
    if ($clean === '' || strpos($clean, '..') !== false) {
        return ['error' => 'Invalid file path.', 'status' => 400];
    }

    $root = realpath(get_app_root());
    if ($root === false) {
        return ['error' => 'Server root unavailable.', 'status' => 500];
    }

    $strippedResources = preg_replace('#^resources/#', '', $clean) ?: $clean;
    $strippedPrefix = preg_replace('#^resources/Alevel/#', '', $clean) ?: $clean;

    $searchRoots = [$root];
    $parentResources = @realpath(dirname($root) . '/resources');
    if ($parentResources !== false && is_dir($parentResources)) {
        $searchRoots[] = $parentResources;
    }

    $allowedRoots = [];
    $candidates = [];
    foreach ($searchRoots as $base) {
        $allowedRoots[] = $base;
        foreach ([$base . '/Alevel', $base . '/resources/Alevel'] as $sub) {
            $realSub = @realpath($sub);
            if ($realSub !== false && is_dir($realSub)) {
                $allowedRoots[] = $realSub;
            }
        }
        $candidates[] = $base . '/' . $clean;
        $candidates[] = $base . '/' . $strippedResources;
        $candidates[] = $base . '/Alevel/' . $strippedPrefix;
        $candidates[] = $base . '/resources/Alevel/' . $clean;
        $candidates[] = $base . '/resources/Alevel/' . $strippedPrefix;
        $candidates[] = $base . '/' . $strippedPrefix;
    }

    $resolvedFile = null;
    foreach ($candidates as $candidate) {
        $real = @realpath($candidate);
        if ($real === false || !is_file($real)) {
            continue;
        }
        foreach ($allowedRoots as $allowedRoot) {
            if (strpos($real, $allowedRoot . DIRECTORY_SEPARATOR) === 0) {
                $resolvedFile = $real;
                break 2;
            }
        }
    }

    if ($resolvedFile === null) {
        return ['error' => 'Resource file not found on server.', 'status' => 404];
    }

    $ext = '.' . strtolower((string) pathinfo($resolvedFile, PATHINFO_EXTENSION));
    $mimeMap = [
        '.png' => 'image/png',
        '.jpg' => 'image/jpeg',
        '.jpeg' => 'image/jpeg',
        '.webp' => 'image/webp',
        '.gif' => 'image/gif',
        '.pdf' => 'application/pdf',
    ];

    if (!in_array($ext, $allowedExtensions, true) || !isset($mimeMap[$ext])) {
        return ['error' => 'Unsupported file type.', 'status' => 403];
    }

    return ['filepath' => $resolvedFile, 'mimeType' => $mimeMap[$ext]];
}
