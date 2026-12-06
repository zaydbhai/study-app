<?php
declare(strict_types=1);
require_once __DIR__ . '/_common.php';

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'GET') {
    send_json(405, ['error' => 'Method not allowed.']);
}

$session = extract_authenticated_user();
if ($session === null) {
    send_json(401, ['error' => 'Authentication required.']);
}

$subjectCode = isset($_GET['subject_code']) && is_string($_GET['subject_code']) ? $_GET['subject_code'] : '9701';
$component = isset($_GET['component']) && is_string($_GET['component']) ? $_GET['component'] : 'all';
$topic = isset($_GET['topic']) && is_string($_GET['topic']) ? $_GET['topic'] : 'all';

$root = get_app_root();
$parentRoot = dirname($root);
$parent2 = dirname($root, 2);
$candidates = [
    $root . '/data/questions.json',
    $root . '/questions.json',
    $parentRoot . '/data/questions.json',
    $parentRoot . '/questions.json',
    $parent2 . '/almeharconstruction.com/public_html/data/questions.json',
    $parent2 . '/almeharconstruction.com/public_html/questions.json',
];
foreach (get_resource_search_bases_php() as $base) {
    $candidates[] = $base . '/questions.json';
    $candidates[] = dirname($base) . '/questions.json';
    $candidates[] = dirname($base) . '/data/questions.json';
}

$questionsFile = null;
foreach ($candidates as $candidate) {
    if (@is_file($candidate)) {
        $questionsFile = $candidate;
        break;
    }
}

if ($questionsFile === null) {
    send_json(200, [
        'questions' => [],
        'datasetAvailable' => false,
        'message' => 'No questions.json found in data/questions.json or public_html root.',
    ]);
}

$raw = file_get_contents($questionsFile);
$data = is_string($raw) ? json_decode($raw, true) : null;
if (!is_array($data)) {
    send_json(500, ['error' => 'Invalid JSON array in questions.json', 'questions' => []]);
}

$filtered = array_values(array_filter($data, static function ($q) use ($subjectCode, $component, $topic): bool {
    if (!is_array($q) || !isset($q['subject_code']) || (string) $q['subject_code'] !== (string) $subjectCode) {
        return false;
    }

    if ($topic !== 'all') {
        $qTopic = trim((string) ($q['topic'] ?? ''));
        if (strcasecmp($qTopic, trim($topic)) !== 0) {
            return false;
        }
    }

    if ($component !== 'all') {
        if (isset($q['paper']) && (string) $q['paper'] === (string) $component) {
            return true;
        }
        if (isset($q['paper_no']) && (string) $q['paper_no'] === (string) $component) {
            return true;
        }
        $pCode = (string) ($q['paper_code'] ?? '');
        if (preg_match('/_(\d)\d$/', $pCode, $matches) === 1) {
            return $matches[1] === (string) $component;
        }
        return false;
    }

    return true;
}));

send_json(200, ['questions' => $filtered, 'datasetAvailable' => true]);
