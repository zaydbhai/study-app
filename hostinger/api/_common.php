<?php
declare(strict_types=1);

if (basename($_SERVER['SCRIPT_FILENAME'] ?? '') === '_common.php') {
    http_response_code(403);
    exit;
}

const SESSION_COOKIE_NAME = 'alevel_session';
const VERIFY_TOKEN_TTL_SEC = 86400; // 24 hours
const RESET_TOKEN_TTL_SEC = 1800;   // 30 minutes
const SESSION_TTL_SEC = 604800;     // 7 days
const RESEND_COOLDOWN_SEC = 30;
const CHALLENGE_TTL_SEC = 300;      // 5 minutes
const RATE_WINDOW_SEC = 900;        // 15 minutes
const MAX_IP_AUTH_REQUESTS = 25;
const MAX_EMAIL_ACTION_REQUESTS = 6;

// Precomputed dummy bcrypt hash for constant-time missing-user login checks
const DUMMY_PASSWORD_HASH = '$2y$10$abcdefghijklmnopqrstuv1234567890123456789012345678901';

const DEFAULT_PREFERENCES = [
    'colorMode' => 'dark',
    'accent' => 'forest',
    'density' => 'comfortable',
    'defaultTimerMinutes' => 75,
    'timerAlert' => true,
    'soundEnabled' => true,
    'studyLevel' => 'ALL',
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

function is_https_request(): bool
{
    if (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') {
        return true;
    }
    if (strtolower((string) ($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '')) === 'https') {
        return true;
    }
    if ((string) ($_SERVER['SERVER_PORT'] ?? '') === '443') {
        return true;
    }
    $appUrl = trim((string) get_config_value('APP_URL', ''));
    if (strpos($appUrl, 'https://') === 0) {
        return true;
    }
    return false;
}

function send_security_headers(): void
{
    header('X-Content-Type-Options: nosniff');
    header('Referrer-Policy: strict-origin-when-cross-origin');
    if (is_https_request()) {
        header('Strict-Transport-Security: max-age=31536000; includeSubDomains');
    }
}

function send_json(int $status, $body): void
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    send_security_headers();
    echo json_encode($body, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    exit;
}

function read_json_body(): array
{
    $raw = file_get_contents('php://input');
    if (!is_string($raw) || strlen($raw) > 2 * 1024 * 1024 || trim($raw) === '') {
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

function get_client_ip(): string
{
    $xff = (string) ($_SERVER['HTTP_X_FORWARDED_FOR'] ?? '');
    if ($xff !== '') {
        $parts = explode(',', $xff);
        return substr(trim($parts[0]), 0, 64);
    }
    return substr((string) ($_SERVER['REMOTE_ADDR'] ?? 'unknown'), 0, 64);
}

function mask_email(string $email): string
{
    $pos = strpos($email, '@');
    if ($pos === false || $pos <= 1) {
        return '***';
    }
    return substr($email, 0, 2) . '***' . substr($email, $pos);
}

function log_security_event(string $event, string $outcome = 'ok', ?string $email = null, ?string $userId = null): void
{
    $logFile = get_store_dir() . '/security-events.log';
    $entry = [
        'ts' => gmdate('c'),
        'event' => $event,
        'outcome' => $outcome,
        'ip' => substr(hash('sha256', get_client_ip()), 0, 12),
    ];
    if ($email !== null && $email !== '') {
        $entry['email'] = mask_email($email);
    }
    if ($userId !== null && $userId !== '') {
        $entry['userId'] = $userId;
    }
    @file_put_contents($logFile, json_encode($entry, JSON_UNESCAPED_SLASHES) . "\n", FILE_APPEND | LOCK_EX);
}

function empty_store(): array
{
    return [
        'accountsById' => [],
        'emailToId' => [],
        'userData' => [],
        'sessionsByHash' => [],
        'rateLimits' => [],
        'challenges' => [],
        'arenaSubmissions' => [],
        'studyCircles' => [],
    ];
}

function normalize_store_shape(array $parsed): array
{
    return [
        'accountsById' => isset($parsed['accountsById']) && is_array($parsed['accountsById']) ? $parsed['accountsById'] : [],
        'emailToId' => isset($parsed['emailToId']) && is_array($parsed['emailToId']) ? $parsed['emailToId'] : [],
        'userData' => isset($parsed['userData']) && is_array($parsed['userData']) ? $parsed['userData'] : [],
        'sessionsByHash' => isset($parsed['sessionsByHash']) && is_array($parsed['sessionsByHash']) ? $parsed['sessionsByHash'] : [],
        'rateLimits' => isset($parsed['rateLimits']) && is_array($parsed['rateLimits']) ? $parsed['rateLimits'] : [],
        'challenges' => isset($parsed['challenges']) && is_array($parsed['challenges']) ? $parsed['challenges'] : [],
        'arenaSubmissions' => isset($parsed['arenaSubmissions']) && is_array($parsed['arenaSubmissions']) ? array_values($parsed['arenaSubmissions']) : [],
        'studyCircles' => isset($parsed['studyCircles']) && is_array($parsed['studyCircles']) ? $parsed['studyCircles'] : [],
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
    static $cached = null;
    if (is_array($cached)) {
        return $cached;
    }

    $storeDir = get_store_dir();
    $filePath = $storeDir . '/portal-store-v2.json';
    if (!is_file($filePath)) {
        return empty_store();
    }

    $fp = @fopen($filePath, 'rb');
    if ($fp === false) {
        return empty_store();
    }

    try {
        if (!flock($fp, LOCK_SH)) {
            return empty_store();
        }
        $raw = stream_get_contents($fp);
        flock($fp, LOCK_UN);
        $decoded = is_string($raw) && trim($raw) !== '' ? json_decode($raw, true) : null;
        $cached = is_array($decoded) ? normalize_store_shape($decoded) : empty_store();
        return $cached;
    } finally {
        fclose($fp);
    }
}

function normalize_email($input): ?string
{
    if (!is_string($input) || preg_match('/[\r\n\0]/', $input) === 1) {
        return null;
    }
    $trimmed = trim($input);
    if ($trimmed === '' || strlen($trimmed) > 254) {
        return null;
    }
    $atPos = strpos($trimmed, '@');
    if ($atPos === false || $atPos === 0 || $atPos !== strrpos($trimmed, '@')) {
        return null;
    }
    $local = substr($trimmed, 0, $atPos);
    $domain = strtolower(substr($trimmed, $atPos + 1));

    if (strlen($local) > 64 || $local[0] === '.' || substr($local, -1) === '.' || strpos($local, '..') !== false) {
        return null;
    }
    if (preg_match('/^[a-zA-Z0-9.!#$%&\'*+\/=?^_`{|}~-]+$/', $local) !== 1) {
        return null;
    }
    if (strlen($domain) > 253 || preg_match('/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/', $domain) !== 1) {
        return null;
    }

    return strtolower($local) . '@' . $domain;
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
    $algo = defined('PASSWORD_ARGON2ID') ? PASSWORD_ARGON2ID : PASSWORD_BCRYPT;
    return password_hash($password, $algo);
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

function verify_dummy_password(string $password): void
{
    password_verify($password, DUMMY_PASSWORD_HASH);
}

function validate_new_password_php(string $password): array
{
    $len = strlen($password);
    if ($len < 8 || $len > 128) {
        return ['ok' => false, 'error' => 'Password must be between 8 and 128 characters.'];
    }

    $commonBreached = [
        'password', 'password1', 'password123', '12345678', '123456789',
        '1234567890', 'qwerty123', 'qwertyui', 'letmein1', 'welcome1',
        'admin123', 'iloveyou', 'passw0rd', '11111111', '00000000',
        'abc12345', 'zaq12wsx', 'dragon12', 'trustno1', 'football',
    ];
    if (in_array(strtolower(trim($password)), $commonBreached, true)) {
        return ['ok' => false, 'error' => 'This password has appeared in known data breaches. Choose a different password.'];
    }

    if (function_exists('curl_init')) {
        $sha1 = strtoupper(sha1($password));
        $prefix = substr($sha1, 0, 5);
        $suffix = substr($sha1, 5);
        $ch = curl_init('https://api.pwnedpasswords.com/range/' . $prefix);
        if ($ch !== false) {
            curl_setopt_array($ch, [
                CURLOPT_RETURNTRANSFER => true,
                CURLOPT_TIMEOUT => 2,
                CURLOPT_CONNECTTIMEOUT => 2,
                CURLOPT_HTTPHEADER => ['Add-Padding: true'],
            ]);
            $resp = curl_exec($ch);
            $code = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
            curl_close($ch);
            if (is_string($resp) && $code === 200) {
                foreach (explode("\n", $resp) as $line) {
                    $parts = explode(':', trim($line));
                    if (count($parts) === 2 && $parts[0] === $suffix && (int) $parts[1] > 0) {
                        return ['ok' => false, 'error' => 'This password appeared in a known data breach. Please choose a different password.'];
                    }
                }
            }
        }
    }

    return ['ok' => true];
}

function sanitize_account_public(array $account): array
{
    return [
        'id' => $account['id'] ?? '',
        'email' => $account['email'] ?? '',
        'pendingEmail' => $account['pendingEmail'] ?? null,
        'emailVerified' => ($account['emailVerified'] ?? false) === true,
        'name' => $account['name'] ?? '',
        'createdAt' => $account['createdAt'] ?? gmdate('c'),
        'bio' => $account['bio'] ?? '',
        'examSessionLabel' => $account['examSessionLabel'] ?? 'May/June 2027',
        'examTargetDate' => $account['examTargetDate'] ?? '2027-05-01',
        'targetSubjects' => $account['targetSubjects'] ?? ['9701', '9702', '9709', '9608'],
        'preferences' => array_merge(DEFAULT_PREFERENCES, is_array($account['preferences'] ?? null) ? $account['preferences'] : []),
        'hasPassword' => !empty($account['passwordHash']),
        'googleConnected' => !empty($account['googleSub']),
    ];
}

function get_google_client_id_php(): string
{
    return trim((string) get_config_value('GOOGLE_CLIENT_ID', ''));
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

    $allowedStudyLevels = ['AS', 'A2', 'ALL'];
    $studyLevel = in_array($input['studyLevel'] ?? '', $allowedStudyLevels, true)
        ? $input['studyLevel']
        : (in_array($current['studyLevel'] ?? '', $allowedStudyLevels, true) ? $current['studyLevel'] : 'ALL');

    return [
        'colorMode' => $colorMode,
        'accent' => $accent,
        'density' => $density,
        'defaultTimerMinutes' => $defaultTimerMinutes,
        'timerAlert' => $timerAlert,
        'soundEnabled' => $soundEnabled,
        'studyLevel' => $studyLevel,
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

    $hostRaw = (string) ($_SERVER['HTTP_X_FORWARDED_HOST'] ?? $_SERVER['HTTP_HOST'] ?? '');
    $host = trim(explode(',', $hostRaw)[0]);
    if ($host !== '' && preg_match('/^[a-zA-Z0-9.-]+(:\d{1,5})?$/', $host) === 1) {
        $isLocal = (strpos($host, 'localhost') === 0 || strpos($host, '127.0.0.1') === 0);
        $useProto = $isLocal ? (is_https_request() ? 'https' : 'http') : 'https';
        return $useProto . '://' . $host;
    }

    return 'http://localhost:3000';
}

function get_session_cookie_token(): ?string
{
    $raw = $_COOKIE[SESSION_COOKIE_NAME] ?? '';
    if (!is_string($raw) || trim($raw) === '') {
        return null;
    }
    return trim($raw);
}

function set_session_cookie_header(string $rawToken, int $maxAgeSec): void
{
    $cookie = SESSION_COOKIE_NAME . '=' . rawurlencode($rawToken)
        . '; Path=/; Max-Age=' . $maxAgeSec . '; HttpOnly';
    if (is_https_request()) {
        $cookie .= '; Secure; SameSite=None; Partitioned';
    } else {
        $cookie .= '; SameSite=Lax';
    }
    header('Set-Cookie: ' . $cookie, false);
}

function set_session_cookie(string $rawToken): void
{
    set_session_cookie_header($rawToken, SESSION_TTL_SEC);
}

function clear_session_cookie(): void
{
    set_session_cookie_header('', 0);
}

function issue_session_token(string $userId, ?string $previousTokenToRevoke = null): array
{
    $rawToken = base64url_encode(random_bytes(32));
    $hash = hash('sha256', $rawToken);
    $csrfToken = base64url_encode(random_bytes(24));
    $exp = time() + SESSION_TTL_SEC;

    with_store_lock(static function (array $store, callable $writeStore) use ($userId, $hash, $csrfToken, $exp, $previousTokenToRevoke): void {
        $now = time();
        $sessions = $store['sessionsByHash'] ?? [];
        foreach ($sessions as $k => $sess) {
            if (!is_array($sess) || ($sess['exp'] ?? 0) < $now) {
                unset($sessions[$k]);
            }
        }
        if ($previousTokenToRevoke !== null && $previousTokenToRevoke !== '') {
            unset($sessions[hash('sha256', $previousTokenToRevoke)]);
        }
        $sessions[$hash] = [
            'userId' => $userId,
            'csrfSecret' => $csrfToken,
            'exp' => $exp,
        ];
        $store['sessionsByHash'] = $sessions;
        $writeStore($store);
    });

    return ['rawToken' => $rawToken, 'csrfToken' => $csrfToken];
}

function revoke_user_sessions(string $userId): void
{
    with_store_lock(static function (array $store, callable $writeStore) use ($userId): void {
        if (empty($store['sessionsByHash']) || !is_array($store['sessionsByHash'])) {
            return;
        }
        $changed = false;
        foreach ($store['sessionsByHash'] as $hash => $sess) {
            if (is_array($sess) && ($sess['userId'] ?? '') === $userId) {
                unset($store['sessionsByHash'][$hash]);
                $changed = true;
            }
        }
        if ($changed) {
            $writeStore($store);
        }
    });
}

function extract_authenticated_user(): ?array
{
    $token = get_session_cookie_token();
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
    $account = $store['accountsById'][$uid] ?? null;
    if ($uid === '' || $exp < time() || !is_array($account) || ($account['emailVerified'] ?? false) !== true) {
        return null;
    }
    return [
        'userId' => $uid,
        'csrfSecret' => (string) ($sess['csrfSecret'] ?? ''),
        'rawToken' => $token,
    ];
}

function verify_csrf_and_origin(?array $session = null): array
{
    $method = strtoupper((string) ($_SERVER['REQUEST_METHOD'] ?? 'GET'));
    if ($method === 'GET' || $method === 'HEAD' || $method === 'OPTIONS') {
        return ['ok' => true];
    }

    $expectedHostRaw = (string) ($_SERVER['HTTP_X_FORWARDED_HOST'] ?? $_SERVER['HTTP_HOST'] ?? '');
    $expectedHost = strtolower(trim(explode(',', $expectedHostRaw)[0]));

    $checkUrl = (string) ($_SERVER['HTTP_ORIGIN'] ?? $_SERVER['HTTP_REFERER'] ?? '');
    if ($checkUrl !== '' && $expectedHost !== '') {
        $parts = parse_url($checkUrl);
        if (!is_array($parts) || empty($parts['host'])) {
            return ['ok' => false, 'status' => 403, 'error' => 'Invalid request origin.'];
        }
        $reqHost = strtolower($parts['host'] . (isset($parts['port']) ? ':' . $parts['port'] : ''));
        if ($reqHost !== $expectedHost) {
            return ['ok' => false, 'status' => 403, 'error' => 'Cross-origin request rejected.'];
        }
    }

    if ((string) ($_SERVER['HTTP_X_REQUESTED_WITH'] ?? '') !== 'XMLHttpRequest') {
        return ['ok' => false, 'status' => 403, 'error' => 'Missing required security header.'];
    }

    if ($session !== null && !empty($session['csrfSecret'])) {
        $provided = (string) ($_SERVER['HTTP_X_CSRF_TOKEN'] ?? '');
        if ($provided === '' || !hash_equals((string) $session['csrfSecret'], $provided)) {
            return ['ok' => false, 'status' => 403, 'error' => 'Invalid or expired security token. Refresh and retry.'];
        }
    }

    return ['ok' => true];
}

function prune_rate_buckets(array $buckets, int $now): array
{
    $out = [];
    foreach ($buckets as $k => $b) {
        if (!is_array($b)) {
            continue;
        }
        $winStart = (int) ($b['windowStart'] ?? 0);
        $lockedUntil = (int) ($b['lockedUntil'] ?? 0);
        if (($now - $winStart) > 7200 && $lockedUntil < $now) {
            continue;
        }
        $out[$k] = $b;
    }
    return $out;
}

function create_step_up_challenge_in_store(array &$store, int $now): array
{
    $a = random_int(4, 17);
    $b = random_int(3, 14);
    $id = base64url_encode(random_bytes(16));
    $challenges = isset($store['challenges']) && is_array($store['challenges']) ? $store['challenges'] : [];
    foreach ($challenges as $k => $rec) {
        if (!is_array($rec) || (int) ($rec['exp'] ?? 0) < $now) {
            unset($challenges[$k]);
        }
    }
    $challenges[$id] = [
        'answerHash' => hash('sha256', (string) ($a + $b)),
        'exp' => $now + CHALLENGE_TTL_SEC,
    ];
    $store['challenges'] = $challenges;
    return ['id' => $id, 'prompt' => 'Verify you are human: what is ' . $a . ' + ' . $b . '?'];
}

function check_action_rate_limit(string $action, string $ip, string $email): array
{
    $now = time();
    $ipKey = 'act_ip:' . hash('sha256', $ip);
    $emailKey = 'act_em:' . $action . ':' . hash('sha256', $email);

    return with_store_lock(static function (array $store, callable $writeStore) use ($now, $ipKey, $emailKey): array {
        $rateLimits = prune_rate_buckets($store['rateLimits'] ?? [], $now);

        $ipB = $rateLimits[$ipKey] ?? ['count' => 0, 'windowStart' => $now, 'failures' => 0, 'lockedUntil' => 0];
        if (($now - (int) $ipB['windowStart']) > RATE_WINDOW_SEC) {
            $ipB['count'] = 0;
            $ipB['windowStart'] = $now;
        }

        $emB = $rateLimits[$emailKey] ?? ['count' => 0, 'windowStart' => $now, 'failures' => 0, 'lockedUntil' => 0, 'lastSentAt' => 0];
        if (($now - (int) $emB['windowStart']) > 3600) {
            $emB['count'] = 0;
            $emB['windowStart'] = $now;
        }

        if ((int) $ipB['count'] >= MAX_IP_AUTH_REQUESTS) {
            $waitSec = max(1, RATE_WINDOW_SEC - ($now - (int) $ipB['windowStart']));
            return ['ok' => false, 'retryAfterSec' => $waitSec];
        }

        $lastSent = (int) ($emB['lastSentAt'] ?? 0);
        if ($lastSent > 0 && ($now - $lastSent) < RESEND_COOLDOWN_SEC) {
            $waitSec = max(1, RESEND_COOLDOWN_SEC - ($now - $lastSent));
            return ['ok' => false, 'retryAfterSec' => $waitSec];
        }

        if ((int) $emB['count'] >= MAX_EMAIL_ACTION_REQUESTS) {
            $waitSec = max(1, 3600 - ($now - (int) $emB['windowStart']));
            return ['ok' => false, 'retryAfterSec' => $waitSec];
        }

        $ipB['count'] = (int) $ipB['count'] + 1;
        $emB['count'] = (int) $emB['count'] + 1;
        $emB['lastSentAt'] = $now;
        $rateLimits[$ipKey] = $ipB;
        $rateLimits[$emailKey] = $emB;
        $store['rateLimits'] = $rateLimits;
        $writeStore($store);
        return ['ok' => true];
    });
}

function check_google_ip_rate_limit_php(string $ip): array
{
    $now = time();
    $ipKey = 'google_ip:' . hash('sha256', $ip);

    return with_store_lock(static function (array $store, callable $writeStore) use ($now, $ipKey): array {
        $rateLimits = prune_rate_buckets($store['rateLimits'] ?? [], $now);
        $ipB = $rateLimits[$ipKey] ?? ['count' => 0, 'windowStart' => $now, 'failures' => 0, 'lockedUntil' => 0];
        if (($now - (int) $ipB['windowStart']) > RATE_WINDOW_SEC) {
            $ipB['count'] = 0;
            $ipB['windowStart'] = $now;
        }
        if ((int) $ipB['count'] >= MAX_IP_AUTH_REQUESTS) {
            $waitSec = max(1, RATE_WINDOW_SEC - ($now - (int) $ipB['windowStart']));
            return ['ok' => false, 'retryAfterSec' => $waitSec];
        }
        $ipB['count'] = (int) $ipB['count'] + 1;
        $rateLimits[$ipKey] = $ipB;
        $store['rateLimits'] = $rateLimits;
        $writeStore($store);
        return ['ok' => true];
    });
}

function base64url_decode_bin(string $input): ?string
{
    if ($input === '') {
        return null;
    }
    $b64 = strtr($input, '-_', '+/');
    $pad = strlen($b64) % 4;
    if ($pad > 0) {
        $b64 .= str_repeat('=', 4 - $pad);
    }
    $decoded = base64_decode($b64, true);
    return $decoded === false ? null : $decoded;
}

function fetch_google_certs_php(bool $forceRefresh = false): ?array
{
    $cachePath = get_store_dir() . '/google-certs-cache.json';
    $now = time();

    if (!$forceRefresh && is_file($cachePath)) {
        $rawCache = @file_get_contents($cachePath);
        $decoded = is_string($rawCache) ? json_decode($rawCache, true) : null;
        if (is_array($decoded) && !empty($decoded['certs']) && is_array($decoded['certs']) && (int) ($decoded['expiresAt'] ?? 0) > $now) {
            return $decoded['certs'];
        }
    }

    $body = null;
    $maxAgeSec = 3600;
    $certsUrl = 'https://www.googleapis.com/oauth2/v1/certs';

    if (function_exists('curl_init')) {
        $ch = curl_init($certsUrl);
        if ($ch !== false) {
            $respHeaders = '';
            curl_setopt_array($ch, [
                CURLOPT_RETURNTRANSFER => true,
                CURLOPT_TIMEOUT => 6,
                CURLOPT_CONNECTTIMEOUT => 4,
                CURLOPT_HEADERFUNCTION => static function ($curl, string $headerLine) use (&$respHeaders): int {
                    $respHeaders .= $headerLine;
                    return strlen($headerLine);
                },
            ]);
            $res = curl_exec($ch);
            $code = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
            curl_close($ch);
            if (is_string($res) && $code >= 200 && $code < 300) {
                $body = $res;
                if (preg_match('/cache-control:[^\r\n]*max-age=(\d+)/i', $respHeaders, $m) === 1) {
                    $maxAgeSec = min(21600, max(60, (int) $m[1]));
                }
            }
        }
    }

    if ($body === null && ini_get('allow_url_fopen')) {
        $ctx = stream_context_create([
            'http' => ['timeout' => 6, 'ignore_errors' => true],
            'ssl' => ['verify_peer' => true, 'verify_peer_name' => true],
        ]);
        $res = @file_get_contents($certsUrl, false, $ctx);
        if (is_string($res) && $res !== '') {
            $body = $res;
        }
    }

    if (!is_string($body) || $body === '') {
        return null;
    }

    $parsed = json_decode($body, true);
    if (!is_array($parsed)) {
        return null;
    }

    $certs = [];
    foreach ($parsed as $kid => $pem) {
        if (is_string($kid) && is_string($pem) && strpos($pem, 'BEGIN CERTIFICATE') !== false) {
            $certs[$kid] = $pem;
        }
    }
    if (count($certs) === 0) {
        return null;
    }

    @file_put_contents(
        $cachePath,
        json_encode(['expiresAt' => $now + $maxAgeSec, 'certs' => $certs], JSON_UNESCAPED_SLASHES),
        LOCK_EX
    );
    return $certs;
}

function verify_google_id_token_php(string $credential, string $expectedClientId): array
{
    $trimmed = trim($credential);
    if ($trimmed === '' || strlen($trimmed) > 8192) {
        return ['ok' => false, 'status' => 400, 'error' => 'Invalid Google sign-in token.'];
    }

    $parts = explode('.', $trimmed);
    if (count($parts) !== 3 || $parts[0] === '' || $parts[1] === '' || $parts[2] === '') {
        return ['ok' => false, 'status' => 400, 'error' => 'Malformed Google sign-in token.'];
    }

    [$headerB64, $payloadB64, $sigB64] = $parts;
    $headerJson = base64url_decode_bin($headerB64);
    $payloadJson = base64url_decode_bin($payloadB64);
    $sigBin = base64url_decode_bin($sigB64);

    if ($headerJson === null || $payloadJson === null || $sigBin === null) {
        return ['ok' => false, 'status' => 400, 'error' => 'Could not decode Google sign-in token.'];
    }

    $header = json_decode($headerJson, true);
    $payload = json_decode($payloadJson, true);
    if (!is_array($header) || !is_array($payload)) {
        return ['ok' => false, 'status' => 400, 'error' => 'Could not read Google sign-in token.'];
    }

    $alg = $header['alg'] ?? '';
    $kid = $header['kid'] ?? '';
    if ($alg !== 'RS256' || !is_string($kid) || $kid === '') {
        return ['ok' => false, 'status' => 400, 'error' => 'Unsupported Google token signature algorithm.'];
    }

    $iss = $payload['iss'] ?? '';
    if ($iss !== 'https://accounts.google.com' && $iss !== 'accounts.google.com') {
        return ['ok' => false, 'status' => 401, 'error' => 'Invalid Google token issuer.'];
    }

    if (($payload['aud'] ?? '') !== $expectedClientId) {
        return ['ok' => false, 'status' => 401, 'error' => 'Google token audience mismatch.'];
    }

    $now = time();
    $exp = $payload['exp'] ?? null;
    $iat = $payload['iat'] ?? null;
    if ((!is_int($exp) && !is_float($exp)) || $exp <= ($now - 30)) {
        return ['ok' => false, 'status' => 401, 'error' => 'Google sign-in session expired. Please try again.'];
    }
    if ((!is_int($iat) && !is_float($iat)) || $iat > ($now + 300)) {
        return ['ok' => false, 'status' => 401, 'error' => 'Invalid Google token timestamp.'];
    }

    if (($payload['email_verified'] ?? false) !== true) {
        return ['ok' => false, 'status' => 403, 'error' => 'Your Google account email must be verified to sign in.'];
    }

    $sub = isset($payload['sub']) && is_string($payload['sub']) ? trim($payload['sub']) : '';
    if ($sub === '' || strlen($sub) > 255) {
        return ['ok' => false, 'status' => 400, 'error' => 'Invalid Google user identifier.'];
    }

    $normalizedEmail = normalize_email($payload['email'] ?? '');
    if ($normalizedEmail === null) {
        return ['ok' => false, 'status' => 400, 'error' => 'Google account did not provide a valid email.'];
    }

    if (!function_exists('openssl_verify')) {
        return ['ok' => false, 'status' => 500, 'error' => 'OpenSSL is required on the server to verify Google sign-in.'];
    }

    $certs = fetch_google_certs_php(false);
    $certPem = is_array($certs) ? ($certs[$kid] ?? null) : null;
    if ($certPem === null) {
        $certs = fetch_google_certs_php(true);
        $certPem = is_array($certs) ? ($certs[$kid] ?? null) : null;
    }

    if ($certs === null) {
        return ['ok' => false, 'status' => 502, 'error' => 'Could not reach Google to verify sign-in. Please try again.'];
    }
    if (!is_string($certPem) || $certPem === '') {
        return ['ok' => false, 'status' => 401, 'error' => 'Google signing certificate not found.'];
    }

    $pubKey = openssl_pkey_get_public($certPem);
    if ($pubKey === false) {
        return ['ok' => false, 'status' => 401, 'error' => 'Invalid Google signing certificate.'];
    }

    $sigOk = openssl_verify($headerB64 . '.' . $payloadB64, $sigBin, $pubKey, OPENSSL_ALGO_SHA256);
    if ($sigOk !== 1) {
        return ['ok' => false, 'status' => 401, 'error' => 'Google token signature verification failed.'];
    }

    $rawName = isset($payload['name']) && is_string($payload['name']) ? trim($payload['name']) : '';
    $fallbackName = explode('@', $normalizedEmail)[0] ?: 'Student';
    $cleanName = substr(strlen($rawName) >= 2 ? $rawName : $fallbackName, 0, 80);
    if (strlen($cleanName) < 2) {
        $cleanName = 'Student';
    }

    return [
        'ok' => true,
        'sub' => $sub,
        'email' => $normalizedEmail,
        'name' => $cleanName,
    ];
}

function has_configured_email_provider_php(): bool
{
    $resendKey = trim((string) get_config_value('RESEND_API_KEY', ''));
    if ($resendKey !== '') {
        return true;
    }
    $smtpHost = trim((string) get_config_value('SMTP_HOST', ''));
    $smtpUser = trim((string) get_config_value('SMTP_USER', ''));
    $smtpPass = trim((string) get_config_value('SMTP_PASS', ''));
    if ($smtpHost !== '' && $smtpUser !== '' && $smtpPass !== '') {
        return true;
    }
    $enablePhpMail = get_config_value('ENABLE_PHP_MAIL', false);
    $mailAllowed = $enablePhpMail === true || $enablePhpMail === 'true' || $enablePhpMail === '1';
    $fromRaw = trim((string) get_config_value('EMAIL_FROM', ''));
    return $mailAllowed && $fromRaw !== '';
}

function escape_html_text(string $value): string
{
    return htmlspecialchars($value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

function extract_email_addr(string $headerAddr): string
{
    if (preg_match('/<([^>]+)>/', $headerAddr, $m) === 1) {
        return trim($m[1]);
    }
    return trim($headerAddr);
}

function smtp_expect($fp, array $expectedCodes, ?string &$lastResponse = null): bool
{
    $response = '';
    while (($line = fgets($fp, 515)) !== false) {
        $response .= $line;
        if (isset($line[3]) && $line[3] === ' ') {
            break;
        }
    }
    $lastResponse = trim(preg_replace('/\s+/', ' ', $response) ?? '');
    $code = (int) substr($response, 0, 3);
    return in_array($code, $expectedCodes, true);
}

function send_smtp_email_php(string $host, int $port, string $user, string $pass, string $fromHeader, string $to, string $subject, string $html, string $text): array
{
    $cleanHost = preg_replace('/[^a-zA-Z0-9.-]/', '', $host);
    $scheme = ($port === 465) ? 'ssl://' : 'tcp://';
    $errno = 0;
    $errstr = '';
    $fp = @stream_socket_client($scheme . $cleanHost . ':' . $port, $errno, $errstr, 12);
    if ($fp === false) {
        $lastErr = error_get_last();
        $detail = $errstr !== '' ? $errstr : (string) ($lastErr['message'] ?? 'connection refused or TLS failed');
        return ['ok' => false, 'error' => 'SMTP connection failed: ' . $detail];
    }

    stream_set_timeout($fp, 12);
    $smtpReply = '';
    if (!smtp_expect($fp, [220], $smtpReply)) {
        fclose($fp);
        return ['ok' => false, 'error' => 'SMTP greeting rejected: ' . $smtpReply];
    }

    $serverName = preg_replace('/[^a-zA-Z0-9.-]/', '', (string) ($_SERVER['HTTP_HOST'] ?? 'localhost')) ?: 'localhost';
    fwrite($fp, "EHLO {$serverName}\r\n");
    if (!smtp_expect($fp, [250], $smtpReply)) {
        fclose($fp);
        return ['ok' => false, 'error' => 'SMTP EHLO failed: ' . $smtpReply];
    }

    if ($port !== 465) {
        fwrite($fp, "STARTTLS\r\n");
        if (!smtp_expect($fp, [220], $smtpReply)) {
            fclose($fp);
            return ['ok' => false, 'error' => 'SMTP STARTTLS failed: ' . $smtpReply];
        }
        $cryptoOk = @stream_socket_enable_crypto($fp, true, STREAM_CRYPTO_METHOD_TLSv1_2_CLIENT | STREAM_CRYPTO_METHOD_TLS_CLIENT);
        if ($cryptoOk !== true) {
            fclose($fp);
            return ['ok' => false, 'error' => 'SMTP TLS handshake failed.'];
        }
        fwrite($fp, "EHLO {$serverName}\r\n");
        if (!smtp_expect($fp, [250], $smtpReply)) {
            fclose($fp);
            return ['ok' => false, 'error' => 'SMTP post-TLS EHLO failed: ' . $smtpReply];
        }
    }

    fwrite($fp, "AUTH LOGIN\r\n");
    if (!smtp_expect($fp, [334], $smtpReply)) {
        fclose($fp);
        return ['ok' => false, 'error' => 'SMTP AUTH LOGIN not accepted: ' . $smtpReply];
    }
    fwrite($fp, base64_encode($user) . "\r\n");
    if (!smtp_expect($fp, [334], $smtpReply)) {
        fclose($fp);
        return ['ok' => false, 'error' => 'SMTP username rejected: ' . $smtpReply];
    }
    fwrite($fp, base64_encode($pass) . "\r\n");
    if (!smtp_expect($fp, [235], $smtpReply)) {
        fclose($fp);
        return ['ok' => false, 'error' => 'SMTP authentication failed (check study@almeharconstruction.com password in api/config.php): ' . $smtpReply];
    }

    $fromEmail = str_replace(["\r", "\n"], '', extract_email_addr($fromHeader));
    fwrite($fp, "MAIL FROM:<{$fromEmail}>\r\n");
    if (!smtp_expect($fp, [250], $smtpReply)) {
        fclose($fp);
        return ['ok' => false, 'error' => 'SMTP MAIL FROM rejected: ' . $smtpReply];
    }

    fwrite($fp, "RCPT TO:<{$to}>\r\n");
    if (!smtp_expect($fp, [250, 251], $smtpReply)) {
        fclose($fp);
        return ['ok' => false, 'error' => 'SMTP RCPT TO rejected: ' . $smtpReply];
    }

    fwrite($fp, "DATA\r\n");
    if (!smtp_expect($fp, [354], $smtpReply)) {
        fclose($fp);
        return ['ok' => false, 'error' => 'SMTP DATA rejected: ' . $smtpReply];
    }

    $boundary = 'bnd_' . bin2hex(random_bytes(12));
    $cleanSubject = str_replace(["\r", "\n"], '', $subject);
    $cleanFromHeader = str_replace(["\r", "\n"], '', $fromHeader);
    $cleanTo = str_replace(["\r", "\n"], '', $to);
    $atPos = strpos($fromEmail, '@');
    $senderDomain = ($atPos !== false ? substr($fromEmail, $atPos + 1) : '') ?: 'localhost';
    $senderDomain = preg_replace('/[^a-zA-Z0-9.-]/', '', $senderDomain) ?: 'localhost';
    $messageId = '<' . bin2hex(random_bytes(12)) . '@' . $senderDomain . '>';

    $encodedText = rtrim(chunk_split(base64_encode(str_replace(["\r\n", "\r", "\n"], "\r\n", $text)), 76, "\r\n"));
    $encodedHtml = rtrim(chunk_split(base64_encode($html), 76, "\r\n"));

    $bodyContent = "Date: " . gmdate('r') . "\r\n"
        . "Message-ID: {$messageId}\r\n"
        . "From: {$cleanFromHeader}\r\n"
        . "Reply-To: {$cleanFromHeader}\r\n"
        . "To: <{$cleanTo}>\r\n"
        . "Subject: {$cleanSubject}\r\n"
        . "MIME-Version: 1.0\r\n"
        . "Content-Type: multipart/alternative; boundary=\"{$boundary}\"\r\n\r\n"
        . "--{$boundary}\r\n"
        . "Content-Type: text/plain; charset=UTF-8\r\n"
        . "Content-Transfer-Encoding: base64\r\n\r\n"
        . $encodedText . "\r\n\r\n"
        . "--{$boundary}\r\n"
        . "Content-Type: text/html; charset=UTF-8\r\n"
        . "Content-Transfer-Encoding: base64\r\n\r\n"
        . $encodedHtml . "\r\n\r\n"
        . "--{$boundary}--";

    fwrite($fp, $bodyContent . "\r\n.\r\n");
    if (!smtp_expect($fp, [250], $smtpReply)) {
        fclose($fp);
        return ['ok' => false, 'error' => 'SMTP message rejected: ' . $smtpReply];
    }

    fwrite($fp, "QUIT\r\n");
    fclose($fp);
    return ['ok' => true, 'deliveryMode' => 'email'];
}

function send_action_email_php(string $to, string $recipientName, string $actionUrl, string $subject, string $heading, string $bodyLine, string $ctaLabel, string $expiryText): array
{
    $safeName = escape_html_text($recipientName !== '' ? $recipientName : 'Student');
    $safeUrl = escape_html_text($actionUrl);
    $cleanTo = str_replace(["\r", "\n"], '', trim($to));

    $html = '<!doctype html><html><body style="margin:0;padding:24px;background-color:#0D1015;color:#F5F5F4;font-family:-apple-system,BlinkMacSystemFont,\'Segoe UI\',Roboto,sans-serif;">'
        . '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background-color:#14171D;border:1px solid #292524;border-radius:12px;overflow:hidden;">'
        . '<tr><td style="padding:28px 32px;border-bottom:1px solid #292524;">'
        . '<p style="margin:0;font-size:11px;letter-spacing:0.14em;text-transform:uppercase;color:#A8A29E;">Cambridge AS &amp; A-Level Desk</p>'
        . '<h1 style="margin:8px 0 0;font-size:22px;line-height:1.3;color:#FAFAF9;">' . escape_html_text($heading) . '</h1>'
        . '</td></tr>'
        . '<tr><td style="padding:28px 32px;">'
        . '<p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#E7E5E4;">Hi ' . $safeName . ',</p>'
        . '<p style="margin:0 0 24px;font-size:14px;line-height:1.6;color:#D6D3D1;">' . escape_html_text($bodyLine) . '</p>'
        . '<table role="presentation" cellspacing="0" cellpadding="0"><tr><td style="border-radius:8px;background-color:#10B981;">'
        . '<a href="' . $safeUrl . '" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:12px 24px;font-size:14px;font-weight:700;color:#052E16;text-decoration:none;border-radius:8px;">' . escape_html_text($ctaLabel) . '</a>'
        . '</td></tr></table>'
        . '<p style="margin:24px 0 6px;font-size:12px;color:#A8A29E;">Or paste this single-use link in your browser (' . escape_html_text($expiryText) . '):</p>'
        . '<p style="margin:0;font-size:12px;word-break:break-all;color:#34D399;"><a href="' . $safeUrl . '" style="color:#34D399;">' . $safeUrl . '</a></p>'
        . '</td></tr>'
        . '<tr><td style="padding:18px 32px;background-color:#0D1015;border-top:1px solid #292524;font-size:12px;color:#78716C;">If you did not request this email, you can safely ignore it.</td></tr>'
        . '</table></body></html>';

    $text = $heading . "\n\nHi " . ($recipientName !== '' ? $recipientName : 'Student') . ",\n\n" . $bodyLine . "\n\nLink (" . $expiryText . "): " . $actionUrl . "\n";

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

    $smtpHost = trim((string) get_config_value('SMTP_HOST', ''));
    $smtpUser = trim((string) get_config_value('SMTP_USER', ''));
    $smtpPass = trim((string) get_config_value('SMTP_PASS', ''));
    $smtpPort = (int) get_config_value('SMTP_PORT', 465);

    if ($smtpHost !== '' && $smtpUser !== '' && $smtpPass !== '') {
        $fromAddress = $configuredFrom !== '' ? $configuredFrom : 'A-Level Study Hub <' . $smtpUser . '>';
        return send_smtp_email_php($smtpHost, $smtpPort > 0 ? $smtpPort : 465, $smtpUser, $smtpPass, $fromAddress, $cleanTo, $subject, $html, $text);
    }

    $enablePhpMail = get_config_value('ENABLE_PHP_MAIL', false);
    $mailAllowed = $enablePhpMail === true || $enablePhpMail === 'true' || $enablePhpMail === '1';
    if ($mailAllowed && $configuredFrom !== '' && function_exists('mail')) {
        $envelopeEmail = str_replace(["\r", "\n"], '', extract_email_addr($configuredFrom));
        $headers = [
            'MIME-Version: 1.0',
            'Content-Type: text/html; charset=UTF-8',
            'From: ' . $configuredFrom,
        ];
        if (filter_var($envelopeEmail, FILTER_VALIDATE_EMAIL) !== false) {
            if (@mail($cleanTo, $subject, $html, implode("\r\n", $headers), '-f' . $envelopeEmail)) {
                return ['ok' => true, 'deliveryMode' => 'email'];
            }
        }
    }

    return [
        'ok' => true,
        'deliveryMode' => 'preview',
        'previewVerifyUrl' => $actionUrl,
    ];
}

function send_verification_email_php(string $to, string $recipientName, string $verifyUrl, bool $isEmailChange = false): array
{
    $subject = $isEmailChange
        ? 'Confirm your new email address - A-Level Study Hub'
        : 'Confirm your email address - A-Level Study Hub';
    $heading = $isEmailChange
        ? 'Confirm your new email address'
        : 'Verify your study account email';
    $bodyLine = $isEmailChange
        ? 'Click the button below to finish updating the email address on your A-Level Study Hub account.'
        : 'Click the button below to verify your email address and unlock your A-Level Study Hub workspace.';

    return send_action_email_php($to, $recipientName, $verifyUrl, $subject, $heading, $bodyLine, 'Confirm Email Address', 'expires in 24 hours');
}

function send_password_reset_email_php(string $to, string $recipientName, string $resetUrl): array
{
    return send_action_email_php(
        $to,
        $recipientName,
        $resetUrl,
        'Reset your password - A-Level Study Hub',
        'Reset your password',
        'We received a request to reset the password for your A-Level Study Hub account. Click the button below to choose a new password.',
        'Reset Password',
        'expires in 30 minutes'
    );
}

function get_resource_search_bases_php(): array
{
    $root = @realpath(get_app_root());
    if ($root === false) {
        return [];
    }

    $candidates = [];
    $configuredDir = trim((string) get_config_value('RESOURCES_DIR', ''));
    if ($configuredDir !== '') {
        $candidates[] = $configuredDir;
    }

    $candidates[] = $root . '/resources';
    $candidates[] = $root;
    $parent1 = dirname($root);
    $candidates[] = $parent1 . '/resources';
    $candidates[] = $parent1;

    $parent2 = dirname($root, 2);
    $candidates[] = $parent2 . '/resources';
    $candidates[] = $parent2 . '/public_html/resources';
    $candidates[] = $parent2 . '/almeharconstruction.com/public_html/resources';

    $parent3 = dirname($root, 3);
    $candidates[] = $parent3 . '/public_html/resources';
    $candidates[] = $parent3 . '/almeharconstruction.com/public_html/resources';

    // Also inspect sibling domain public_html/resources folders in same Hostinger account
    foreach ([$parent1, $parent2] as $domainsBase) {
        $matches = @glob($domainsBase . '/*/public_html/resources', GLOB_ONLYDIR);
        if (is_array($matches)) {
            foreach ($matches as $m) {
                $candidates[] = $m;
            }
        }
    }

    $bases = [];
    foreach ($candidates as $cand) {
        $real = @realpath($cand);
        if ($real !== false && is_dir($real) && !in_array($real, $bases, true)) {
            $bases[] = $real;
        }
    }
    return $bases;
}

function get_alevel_resource_dirs_php(): array
{
    $bases = get_resource_search_bases_php();
    $dirs = [];
    foreach ($bases as $base) {
        foreach ([$base . '/Alevel', $base . '/resources/Alevel', $base] as $cand) {
            $real = @realpath($cand);
            if ($real === false || !is_dir($real)) {
                continue;
            }
            $hasAlevelStructure = is_dir($real . '/Alevel Past Papers')
                || is_dir($real . '/questions')
                || is_dir($real . '/mark_schemes')
                || is_dir($real . '/Alevel notes')
                || is_dir($real . '/samples');
            if (basename($real) === 'Alevel' || $hasAlevelStructure) {
                if (!in_array($real, $dirs, true)) {
                    $dirs[] = $real;
                }
            }
        }
    }
    return $dirs;
}

function resolve_safe_resource_file(string $requestedPath, array $allowedExtensions): array
{
    $clean = str_replace(["\0", '\\'], ['', '/'], $requestedPath);
    $clean = preg_replace('#^(\./)+#', '', ltrim($clean, '/')) ?? '';
    if ($clean === '' || strpos($clean, '..') !== false) {
        return ['error' => 'Invalid file path.', 'status' => 400];
    }

    $searchRoots = get_resource_search_bases_php();
    if (count($searchRoots) === 0) {
        return ['error' => 'Server root unavailable.', 'status' => 500];
    }

    $strippedResources = preg_replace('#^resources/#', '', $clean) ?: $clean;
    $strippedPrefix = preg_replace('#^(?:resources/)?Alevel/#', '', $clean) ?: $clean;
    $isBareFilename = (strpos($clean, '/') === false);

    $allowedRoots = [];
    $candidates = [];
    foreach ($searchRoots as $base) {
        $allowedRoots[] = $base;
        foreach ([$base . '/Alevel', $base . '/resources/Alevel'] as $sub) {
            $realSub = @realpath($sub);
            if ($realSub !== false && is_dir($realSub) && !in_array($realSub, $allowedRoots, true)) {
                $allowedRoots[] = $realSub;
            }
        }
        $candidates[] = $base . '/' . $clean;
        $candidates[] = $base . '/' . $strippedResources;
        $candidates[] = $base . '/Alevel/' . $strippedPrefix;
        $candidates[] = $base . '/resources/Alevel/' . $clean;
        $candidates[] = $base . '/resources/Alevel/' . $strippedPrefix;
        $candidates[] = $base . '/' . $strippedPrefix;
        if ($isBareFilename) {
            $candidates[] = $base . '/Alevel/questions/' . $clean;
            $candidates[] = $base . '/Alevel/mark_schemes/' . $clean;
            $candidates[] = $base . '/questions/' . $clean;
            $candidates[] = $base . '/mark_schemes/' . $clean;
        }
    }

    foreach (get_alevel_resource_dirs_php() as $alevelDir) {
        if (!in_array($alevelDir, $allowedRoots, true)) {
            $allowedRoots[] = $alevelDir;
        }
        $candidates[] = $alevelDir . '/' . $strippedPrefix;
        $candidates[] = $alevelDir . '/' . $clean;
        if ($isBareFilename) {
            $candidates[] = $alevelDir . '/questions/' . $clean;
            $candidates[] = $alevelDir . '/mark_schemes/' . $clean;
        }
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

function is_valid_mcq_option_php($val): bool
{
    if (!is_string($val)) {
        return false;
    }
    return in_array(strtoupper(trim($val)), ['A', 'B', 'C', 'D'], true);
}

function normalize_mcq_paper_key_php(string $rawKey): string
{
    $stem = preg_replace('/\.(pdf|png|jpe?g|webp)$/i', '', trim($rawKey)) ?? trim($rawKey);
    $stem = preg_replace('/^(?:q|ms|m)_/i', '', $stem) ?? $stem;
    if (preg_match('/^(\d{4})_([smwy]\d{2})(?:_(?:qp|ms))?_(\d{1,2})/i', $stem, $m) === 1) {
        return $m[1] . '_' . strtolower($m[2]) . '_' . $m[3];
    }
    return strtolower($stem);
}

function list_candidate_mcq_answers_json_files_php(): array
{
    $root = get_app_root();
    $parentRoot = dirname($root);
    $parent2 = dirname($root, 2);
    $configured = trim((string) get_config_value('MCQ_ANSWERS_JSON_PATH', ''));

    $candidates = [];
    if ($configured !== '') {
        $candidates[] = ($configured[0] === '/') ? $configured : ($root . '/' . ltrim($configured, '/'));
    }

    foreach ([
        $parentRoot . '/data/mcq_answers.json',
        $parentRoot . '/mcq_answers.json',
        $parent2 . '/almeharconstruction.com/public_html/data/mcq_answers.json',
        $parent2 . '/almeharconstruction.com/public_html/mcq_answers.json',
        $root . '/resources/mcq_answers.json',
        $root . '/resources/Alevel/mcq_answers.json',
        $root . '/data/mcq_answers.json',
        $root . '/mcq_answers.json',
    ] as $path) {
        $candidates[] = $path;
    }

    foreach ([$parentRoot, $parent2] as $domainsBase) {
        $matches = @glob($domainsBase . '/*/public_html');
        if (is_array($matches)) {
            foreach ($matches as $m) {
                $candidates[] = $m . '/data/mcq_answers.json';
                $candidates[] = $m . '/mcq_answers.json';
            }
        }
    }

    foreach (get_resource_search_bases_php() as $base) {
        $candidates[] = $base . '/mcq_answers.json';
        $candidates[] = $base . '/Alevel/mcq_answers.json';
        $candidates[] = dirname($base) . '/mcq_answers.json';
        $candidates[] = dirname($base) . '/data/mcq_answers.json';
    }

    return array_values(array_unique($candidates));
}

function load_mcq_answers_map_php(): array
{
    static $cached = null;
    if (is_array($cached)) {
        return $cached;
    }

    $papers = [];
    foreach (list_candidate_mcq_answers_json_files_php() as $candidate) {
        if (!@is_file($candidate)) {
            continue;
        }
        $raw = @file_get_contents($candidate);
        $parsed = is_string($raw) ? json_decode($raw, true) : null;
        if (!is_array($parsed)) {
            continue;
        }

        $rawPapers = (isset($parsed['papers']) && is_array($parsed['papers'])) ? $parsed['papers'] : $parsed;
        foreach ($rawPapers as $rawCode => $entry) {
            if (in_array((string) $rawCode, ['version', 'updatedAt', 'paperCount', 'answerCount'], true) || !is_array($entry)) {
                continue;
            }
            $normCode = normalize_mcq_paper_key_php((string) $rawCode);
            $cleanMap = [];
            $isList = array_keys($entry) === range(0, count($entry) - 1);
            if ($isList) {
                foreach ($entry as $idx => $val) {
                    $ans = strtoupper(trim((string) $val));
                    if (in_array($ans, ['A', 'B', 'C', 'D'], true)) {
                        $cleanMap[(string) ($idx + 1)] = $ans;
                    }
                }
            } else {
                foreach ($entry as $k => $val) {
                    $kStr = trim((string) $k);
                    $ans = strtoupper(trim((string) $val));
                    if (preg_match('/^\d{1,2}$/', $kStr) === 1 && in_array($ans, ['A', 'B', 'C', 'D'], true)) {
                        $cleanMap[(string) ((int) $kStr)] = $ans;
                    }
                }
            }
            if ($normCode !== '' && count($cleanMap) > 0) {
                $papers[$normCode] = $cleanMap;
            }
        }
        break;
    }

    $cached = $papers;
    return $cached;
}

function hydrate_questions_with_mcq_answers_php(array $questions): array
{
    $mcqPapers = load_mcq_answers_map_php();
    if (count($mcqPapers) === 0 || count($questions) === 0) {
        return $questions;
    }

    foreach ($questions as $idx => $q) {
        if (!is_array($q) || is_valid_mcq_option_php($q['answer'] ?? null)) {
            continue;
        }
        $pCode = isset($q['paper_code']) ? normalize_mcq_paper_key_php((string) $q['paper_code']) : '';
        $idStr = trim((string) ($q['id'] ?? ''));
        $idMatch = [];
        $hasIdMatch = preg_match('/^(.+?)_(\d{1,2})$/', $idStr, $idMatch) === 1;
        $lookupCode = $pCode !== '' ? $pCode : ($hasIdMatch ? normalize_mcq_paper_key_php($idMatch[1]) : '');
        $qNoRaw = isset($q['question_no']) ? trim((string) $q['question_no']) : ($hasIdMatch ? $idMatch[2] : '');
        $qNo = preg_match('/^\d+$/', $qNoRaw) === 1 ? (string) ((int) $qNoRaw) : '';

        if ($lookupCode !== '' && $qNo !== '' && isset($mcqPapers[$lookupCode][$qNo])) {
            $questions[$idx]['answer'] = $mcqPapers[$lookupCode][$qNo];
            if (empty($questions[$idx]['answer_status'])) {
                $questions[$idx]['answer_status'] = 'verified';
            }
        }
    }

    return $questions;
}

