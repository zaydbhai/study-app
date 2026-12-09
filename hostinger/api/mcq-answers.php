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

$paperKey = trim((string) ($_GET['paper_key'] ?? $_GET['paper_code'] ?? ''));
if ($paperKey === '') {
    send_json(400, ['error' => 'Missing paper_key parameter.']);
}

$paperCode = normalize_mcq_paper_key_php($paperKey);
$papers = load_mcq_answers_map_php();
$answersMap = isset($papers[$paperCode]) && is_array($papers[$paperCode]) ? $papers[$paperCode] : [];
$source = count($answersMap) > 0 ? 'mcq_answers_json' : 'none';

if ($source === 'none' && $paperCode !== '') {
    $root = get_app_root();
    $parentRoot = dirname($root);
    $qCandidates = [
        $parentRoot . '/data/questions.json',
        $parentRoot . '/questions.json',
        $root . '/data/questions.json',
        $root . '/resources/Alevel/questions.json',
        $root . '/questions.json',
    ];
    foreach (get_resource_search_bases_php() as $base) {
        $qCandidates[] = dirname($base) . '/data/questions.json';
        $qCandidates[] = $base . '/Alevel/questions.json';
    }
    foreach (array_values(array_unique($qCandidates)) as $cand) {
        if (!@is_file($cand)) {
            continue;
        }
        $raw = @file_get_contents($cand);
        $parsed = is_string($raw) ? json_decode($raw, true) : null;
        if (!is_array($parsed)) {
            continue;
        }
        foreach ($parsed as $q) {
            if (!is_array($q) || !is_valid_mcq_option_php($q['answer'] ?? null)) {
                continue;
            }
            $qPaper = isset($q['paper_code']) ? normalize_mcq_paper_key_php((string) $q['paper_code']) : '';
            if ($qPaper !== $paperCode) {
                continue;
            }
            $qNo = isset($q['question_no']) ? (int) $q['question_no'] : 0;
            if ($qNo <= 0 && preg_match('/_(\d{1,2})$/', (string) ($q['id'] ?? ''), $m) === 1) {
                $qNo = (int) $m[1];
            }
            if ($qNo >= 1 && $qNo <= 45) {
                $answersMap[(string) $qNo] = strtoupper(trim((string) $q['answer']));
            }
        }
        if (count($answersMap) > 0) {
            $source = 'questions_dataset';
            break;
        }
    }
}

if (count($answersMap) === 0) {
    send_json(200, [
        'found' => false,
        'paperKey' => $paperKey,
        'paperCode' => $paperCode,
        'source' => 'none',
        'answersMap' => new stdClass(),
        'answers' => [],
    ]);
}

$maxQ = max(array_map('intval', array_keys($answersMap)));
$expectedMin = (preg_match('/^(9708|9706)_/', $paperCode) === 1) ? 30 : ($maxQ > 30 ? 40 : $maxQ);
$totalLen = max($maxQ, $expectedMin);
$answers = [];
for ($i = 1; $i <= $totalLen; $i++) {
    $answers[] = $answersMap[(string) $i] ?? '';
}

send_json(200, [
    'found' => true,
    'paperKey' => $paperKey,
    'paperCode' => $paperCode,
    'source' => $source,
    'answersMap' => $answersMap,
    'answers' => $answers,
]);
