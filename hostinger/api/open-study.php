<?php
declare(strict_types=1);
require_once __DIR__ . '/_common.php';

if (strtoupper((string) ($_SERVER['REQUEST_METHOD'] ?? 'GET')) !== 'GET') {
    send_json(405, ['error' => 'Method not allowed.']);
}

$session = extract_authenticated_user();
if ($session === null) {
    send_json(401, ['error' => 'Authentication required.']);
}

const OPEN_STUDY_CACHE_TTL_SEC = 86400;
const OPEN_STUDY_UA = 'ALevelStudyDesk/1.0 (https://almeharconstruction.com; open-education-client)';

function open_study_allowed_host(string $source): string
{
    return $source === 'wikipedia' ? 'en.wikipedia.org' : 'en.wikibooks.org';
}

function open_study_cache_path(string $cacheKey): ?string
{
    $dir = get_store_dir() . '/open-study-cache';
    if (!is_dir($dir) && !@mkdir($dir, 0750, true)) {
        return null;
    }
    return $dir . '/' . hash('sha256', $cacheKey) . '.json';
}

function open_study_read_cache(string $cacheKey)
{
    $path = open_study_cache_path($cacheKey);
    if ($path === null || !@is_file($path)) {
        return null;
    }
    $raw = @file_get_contents($path);
    $parsed = is_string($raw) ? json_decode($raw, true) : null;
    if (!is_array($parsed) || !isset($parsed['savedAt']) || !array_key_exists('data', $parsed)) {
        return null;
    }
    if ((time() - (int) $parsed['savedAt']) >= OPEN_STUDY_CACHE_TTL_SEC) {
        return null;
    }
    return $parsed['data'];
}

function open_study_write_cache(string $cacheKey, $data): void
{
    $path = open_study_cache_path($cacheKey);
    if ($path === null) {
        return;
    }
    @file_put_contents($path, json_encode(['savedAt' => time(), 'data' => $data], JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE), LOCK_EX);
}

function open_study_fetch_json(string $source, string $urlPathAndQuery): ?array
{
    $host = open_study_allowed_host($source);
    $url = 'https://' . $host . $urlPathAndQuery;
    $body = null;

    if (function_exists('curl_init')) {
        $ch = curl_init($url);
        if ($ch !== false) {
            curl_setopt_array($ch, [
                CURLOPT_RETURNTRANSFER => true,
                CURLOPT_TIMEOUT => 9,
                CURLOPT_CONNECTTIMEOUT => 5,
                CURLOPT_FOLLOWLOCATION => true,
                CURLOPT_HTTPHEADER => [
                    'User-Agent: ' . OPEN_STUDY_UA,
                    'Accept: application/json',
                ],
            ]);
            $res = curl_exec($ch);
            $code = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
            curl_close($ch);
            if (is_string($res) && $code >= 200 && $code < 300) {
                $body = $res;
            }
        }
    }

    if ($body === null && ini_get('allow_url_fopen')) {
        $ctx = stream_context_create([
            'http' => [
                'timeout' => 9,
                'header' => "User-Agent: " . OPEN_STUDY_UA . "\r\nAccept: application/json\r\n",
            ],
            'ssl' => ['verify_peer' => true, 'verify_peer_name' => true],
        ]);
        $res = @file_get_contents($url, false, $ctx);
        if (is_string($res) && $res !== '') {
            $body = $res;
        }
    }

    if (!is_string($body) || $body === '') {
        return null;
    }
    $decoded = json_decode($body, true);
    return is_array($decoded) ? $decoded : null;
}

function open_study_fetch_wiki_card(string $rawTitle): ?array
{
    $decoded = substr(trim(rawurldecode($rawTitle)), 0, 180);
    if ($decoded === '') {
        return null;
    }

    $cacheKey = 'wiki_card:' . strtolower($decoded);
    $cached = open_study_read_cache($cacheKey);
    if (is_array($cached)) {
        return $cached;
    }

    $slug = rawurlencode(str_replace(' ', '_', $decoded));
    $data = open_study_fetch_json('wikipedia', '/api/rest_v1/page/summary/' . $slug);
    if (!is_array($data)) {
        return null;
    }

    $title = isset($data['title']) && is_string($data['title']) ? trim($data['title']) : '';
    $extract = isset($data['extract']) && is_string($data['extract']) ? trim($data['extract']) : '';
    $type = isset($data['type']) && is_string($data['type']) ? $data['type'] : '';
    if ($title === '' || $extract === '' || $type === 'disambiguation') {
        return null;
    }

    $desc = isset($data['description']) && is_string($data['description']) && trim($data['description']) !== ''
        ? trim($data['description'])
        : 'Wikipedia topic summary';
    $desktopUrl = $data['content_urls']['desktop']['page'] ?? ('https://en.wikipedia.org/wiki/' . rawurlencode(str_replace(' ', '_', $title)));
    $card = [
        'id' => preg_replace('/\s+/', '_', strtolower($title)),
        'term' => $title,
        'summary' => $extract,
        'description' => $desc,
        'url' => $desktopUrl,
        'source' => 'Wikipedia · CC BY-SA 4.0',
    ];
    if (!empty($data['thumbnail']['source']) && is_string($data['thumbnail']['source'])) {
        $card['thumbnailUrl'] = $data['thumbnail']['source'];
    }

    open_study_write_cache($cacheKey, $card);
    return $card;
}

$action = isset($_GET['action']) && is_string($_GET['action']) ? $_GET['action'] : '';

if ($action === 'notes_index') {
    $subject = isset($_GET['subject']) && is_string($_GET['subject']) ? trim($_GET['subject']) : '9701';
    $prefixMap = [
        '9701' => ['prefix' => 'A-level_Chemistry', 'label' => 'Wikibooks · A-level Chemistry'],
        '9702' => ['prefix' => 'A-level_Physics', 'label' => 'Wikibooks · A-level Physics'],
        '9709' => ['prefix' => 'A-level_Mathematics', 'label' => 'Wikibooks · A-level Mathematics'],
        '9608' => ['prefix' => 'A-level_Computing', 'label' => 'Wikibooks · A-level Computing'],
        '9618' => ['prefix' => 'A-level_Computing', 'label' => 'Wikibooks · A-level Computing'],
    ];
    $meta = $prefixMap[$subject] ?? $prefixMap['9701'];
    $cacheKey = 'notes_index:' . $meta['prefix'];
    $cached = open_study_read_cache($cacheKey);
    if (is_array($cached)) {
        $cached['subjectCode'] = $subject;
        send_json(200, $cached);
    }

    $payload = open_study_fetch_json(
        'wikibooks',
        '/w/api.php?action=query&list=allpages&apprefix=' . rawurlencode($meta['prefix'] . '/') . '&aplimit=90&format=json'
    );
    if ($payload === null) {
        send_json(502, ['error' => 'Could not reach Wikibooks open-source library.']);
    }

    $rawPages = is_array($payload['query']['allpages'] ?? null) ? $payload['query']['allpages'] : [];
    $prefixSpaces = str_replace('_', ' ', $meta['prefix']) . '/';
    $chapters = [];
    foreach ($rawPages as $p) {
        $title = is_array($p) && isset($p['title']) ? trim((string) $p['title']) : '';
        if ($title === '' || preg_match('#/(Print version|Contents|Contributors|Index|About|Glossary|Appendix)#i', $title) === 1) {
            continue;
        }
        $withSpaces = str_replace('_', ' ', $title);
        $shortTitle = stripos($withSpaces, $prefixSpaces) === 0
            ? str_replace('/', ' › ', substr($withSpaces, strlen($prefixSpaces)))
            : $withSpaces;

        $chapters[] = [
            'title' => $title,
            'shortTitle' => $shortTitle,
            'url' => 'https://en.wikibooks.org/wiki/' . rawurlencode(str_replace(' ', '_', $title)),
            'source' => $meta['label'],
        ];
    }

    $out = [
        'subjectCode' => $subject,
        'sourceLabel' => $meta['label'],
        'chapters' => $chapters,
    ];
    if (count($chapters) > 0) {
        open_study_write_cache($cacheKey, $out);
    }
    send_json(200, $out);
}

if ($action === 'note_content') {
    $title = isset($_GET['title']) && is_string($_GET['title']) ? substr(trim($_GET['title']), 0, 200) : '';
    $source = (isset($_GET['source']) && $_GET['source'] === 'wikipedia') ? 'wikipedia' : 'wikibooks';
    if ($title === '') {
        send_json(400, ['error' => 'Missing article title.']);
    }

    $cacheKey = 'note_content:' . $source . ':' . $title;
    $cached = open_study_read_cache($cacheKey);
    if (is_array($cached)) {
        send_json(200, $cached);
    }

    $data = open_study_fetch_json(
        $source,
        '/w/api.php?action=query&prop=extracts|info&inprop=url&explaintext=1&exsectionformat=wiki&redirects=1&titles=' . rawurlencode($title) . '&format=json'
    );
    if ($data === null) {
        send_json(502, ['error' => 'Could not reach open-source wiki endpoint.']);
    }

    $pages = is_array($data['query']['pages'] ?? null) ? array_values($data['query']['pages']) : [];
    $page = $pages[0] ?? null;
    $extract = is_array($page) && isset($page['extract']) && is_string($page['extract']) ? trim($page['extract']) : '';
    if (!is_array($page) || array_key_exists('missing', $page) || $extract === '') {
        send_json(404, ['error' => 'Open-source article extract not available for this title.']);
    }

    $resolvedTitle = isset($page['title']) && is_string($page['title']) ? $page['title'] : $title;
    $lines = explode("\n", str_replace("\r\n", "\n", $extract));
    $sections = [];
    $currentHeading = $resolvedTitle;
    $currentLines = [];
    foreach ($lines as $line) {
        if (preg_match('/^={2,5}\s*(.+?)\s*={2,5}\s*$/', trim($line), $m) === 1) {
            $body = trim(preg_replace("/\n{3,}/", "\n\n", implode("\n", $currentLines)) ?? '');
            if ($body !== '') {
                $sections[] = ['heading' => $currentHeading, 'body' => $body];
            }
            $currentHeading = trim($m[1]);
            $currentLines = [];
        } else {
            $currentLines[] = $line;
        }
    }
    $tailBody = trim(preg_replace("/\n{3,}/", "\n\n", implode("\n", $currentLines)) ?? '');
    if ($tailBody !== '') {
        $sections[] = ['heading' => $currentHeading, 'body' => $tailBody];
    }
    if (count($sections) === 0) {
        $sections[] = ['heading' => $resolvedTitle, 'body' => $extract];
    }

    $host = open_study_allowed_host($source);
    $content = [
        'title' => $resolvedTitle,
        'url' => (isset($page['fullurl']) && is_string($page['fullurl'])) ? $page['fullurl'] : ('https://' . $host . '/wiki/' . rawurlencode(str_replace(' ', '_', $resolvedTitle))),
        'sourceLabel' => $source === 'wikipedia' ? 'Wikipedia' : 'Wikibooks',
        'license' => 'CC BY-SA 4.0',
        'sections' => $sections,
    ];
    open_study_write_cache($cacheKey, $content);
    send_json(200, $content);
}

if ($action === 'search_notes') {
    $q = isset($_GET['q']) && is_string($_GET['q']) ? substr(trim($_GET['q']), 0, 120) : '';
    $source = (isset($_GET['source']) && $_GET['source'] === 'wikipedia') ? 'wikipedia' : 'wikibooks';
    if (strlen($q) < 2) {
        send_json(200, ['results' => []]);
    }

    $cacheKey = 'search_notes:' . $source . ':' . strtolower($q);
    $cached = open_study_read_cache($cacheKey);
    if (is_array($cached)) {
        send_json(200, ['results' => $cached]);
    }

    $payload = open_study_fetch_json(
        $source,
        '/w/api.php?action=opensearch&search=' . rawurlencode($q) . '&limit=12&namespace=0&format=json'
    );
    if ($payload === null) {
        send_json(502, ['error' => 'Search request to open-source library failed.']);
    }

    $titles = is_array($payload[1] ?? null) ? $payload[1] : [];
    $urls = is_array($payload[3] ?? null) ? $payload[3] : [];
    $label = $source === 'wikipedia' ? 'Wikipedia' : 'Wikibooks';
    $host = open_study_allowed_host($source);

    $results = [];
    foreach ($titles as $idx => $t) {
        $titleStr = (string) $t;
        $u = (isset($urls[$idx]) && is_string($urls[$idx]) && $urls[$idx] !== '')
            ? $urls[$idx]
            : ('https://' . $host . '/wiki/' . rawurlencode(str_replace(' ', '_', $titleStr)));
        $results[] = [
            'title' => $titleStr,
            'url' => $u,
            'source' => $label . ' (CC BY-SA 4.0)',
        ];
    }

    if (count($results) > 0) {
        open_study_write_cache($cacheKey, $results);
    }
    send_json(200, ['results' => $results]);
}

if ($action === 'flashcards') {
    $rawTitles = isset($_GET['titles']) && is_string($_GET['titles']) ? $_GET['titles'] : '';
    $parts = array_values(array_unique(array_filter(array_map('trim', explode('|', $rawTitles)))));
    $cards = [];
    foreach (array_slice($parts, 0, 15) as $title) {
        $card = open_study_fetch_wiki_card($title);
        if ($card !== null) {
            $cards[] = $card;
        }
    }
    send_json(200, ['cards' => $cards]);
}

if ($action === 'search_flashcard') {
    $q = isset($_GET['q']) && is_string($_GET['q']) ? substr(trim($_GET['q']), 0, 120) : '';
    if (strlen($q) < 2) {
        send_json(200, ['cards' => []]);
    }
    $payload = open_study_fetch_json(
        'wikipedia',
        '/w/api.php?action=opensearch&search=' . rawurlencode($q) . '&limit=4&namespace=0&format=json'
    );
    $titles = is_array($payload[1] ?? null) ? $payload[1] : [];
    $cards = [];
    foreach (array_slice($titles, 0, 4) as $title) {
        $card = open_study_fetch_wiki_card((string) $title);
        if ($card !== null) {
            $cards[] = $card;
        }
    }
    send_json(200, ['cards' => $cards]);
}

send_json(400, ['error' => 'Unknown open-study action.']);
