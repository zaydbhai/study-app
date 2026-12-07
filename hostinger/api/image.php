<?php
declare(strict_types=1);
require_once __DIR__ . '/_common.php';

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'GET') {
    send_json(405, ['error' => 'Method not allowed.']);
}

$session = extract_authenticated_user();
if ($session === null) {
    send_json(403, ['error' => 'Access Denied. Please log in through the portal.']);
}

$requested = isset($_GET['file']) && is_string($_GET['file']) ? $_GET['file'] : '';
$resolved = resolve_safe_resource_file($requested, ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.pdf']);
if (isset($resolved['error'])) {
    send_json((int) $resolved['status'], ['error' => $resolved['error']]);
}

$filepath = (string) $resolved['filepath'];
$stat = @stat($filepath);
$size = is_array($stat) && isset($stat['size']) ? (int) $stat['size'] : (int) @filesize($filepath);
$mtime = is_array($stat) && isset($stat['mtime']) ? (int) $stat['mtime'] : (int) @filemtime($filepath);
$etag = 'W/"' . $size . '-' . $mtime . '"';

header('ETag: ' . $etag);
if ($mtime > 0) {
    header('Last-Modified: ' . gmdate('D, d M Y H:i:s', $mtime) . ' GMT');
}
header('Cache-Control: private, max-age=86400');
send_security_headers();

$ifNoneMatch = (string) ($_SERVER['HTTP_IF_NONE_MATCH'] ?? '');
if ($ifNoneMatch !== '' && strpos($ifNoneMatch, $etag) !== false) {
    http_response_code(304);
    exit;
}

header('Content-Type: ' . $resolved['mimeType']);
header('Content-Length: ' . $size);
readfile($filepath);
exit;
