<?php
declare(strict_types=1);
require_once __DIR__ . '/_common.php';

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'GET') {
    send_json(405, ['error' => 'Method not allowed.']);
}

$session = extract_bearer_user();
if ($session === null) {
    send_json(403, ['error' => 'Access Denied. Please log in through the portal.']);
}

$requested = isset($_GET['file']) && is_string($_GET['file']) ? $_GET['file'] : '';
$resolved = resolve_safe_resource_file($requested, ['.pdf']);
if (isset($resolved['error'])) {
    send_json((int) $resolved['status'], ['error' => $resolved['error']]);
}

$filepath = (string) $resolved['filepath'];
$safeName = preg_replace('/[^a-zA-Z0-9._-]/', '_', basename($filepath)) ?: 'paper.pdf';
header('Content-Type: application/pdf');
header('Content-Length: ' . filesize($filepath));
header('Content-Disposition: inline; filename="' . $safeName . '"');
header('X-Content-Type-Options: nosniff');
header('Cache-Control: private, max-age=3600');
readfile($filepath);
exit;
