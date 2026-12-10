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
$allowedComponents = [];
if (isset($_GET['components']) && is_string($_GET['components']) && trim($_GET['components']) !== '') {
    foreach (explode(',', $_GET['components']) as $cItem) {
        $trimmedC = trim($cItem);
        if (preg_match('/^\d+$/', $trimmedC) === 1) {
            $allowedComponents[] = $trimmedC;
        }
        if (count($allowedComponents) >= 10) {
            break;
        }
    }
}
$topic = isset($_GET['topic']) && is_string($_GET['topic']) ? $_GET['topic'] : 'all';
$topicsFilter = [];
if (isset($_GET['topics']) && is_string($_GET['topics']) && $_GET['topics'] !== '') {
    $decodedTopics = json_decode($_GET['topics'], true);
    if (is_array($decodedTopics)) {
        foreach (array_slice($decodedTopics, 0, 50) as $tItem) {
            if (is_string($tItem)) {
                $trimmedT = strtolower(trim(substr($tItem, 0, 140)));
                if ($trimmedT !== '' && $trimmedT !== 'all') {
                    $topicsFilter[$trimmedT] = true;
                }
            }
        }
    }
} elseif ($topic !== 'all' && trim($topic) !== '') {
    $topicsFilter[strtolower(trim($topic))] = true;
}
$refresh = isset($_GET['refresh']) && $_GET['refresh'] === '1';
$summaryOnly = isset($_GET['summary']) && $_GET['summary'] === '1';
$includeIdMap = isset($_GET['include_id_map']) && $_GET['include_id_map'] === '1';
$limitRaw = isset($_GET['limit']) ? (int) $_GET['limit'] : 0;
$limit = $limitRaw > 0 ? min(200, $limitRaw) : 0;
$selectionModeRaw = isset($_GET['selection_mode']) && is_string($_GET['selection_mode']) ? $_GET['selection_mode'] : '';
$selectionMode = ($selectionModeRaw === 'unseen' || $selectionModeRaw === 'random') ? $selectionModeRaw : '';

function is_sample_only_questions_dataset(array $records): bool
{
    $count = count($records);
    if ($count === 0 || $count > 20) {
        return false;
    }
    foreach ($records as $item) {
        if (!is_array($item)) {
            return false;
        }
        $id = isset($item['id']) ? (string) $item['id'] : '';
        if (strpos($id, 'sample_') !== 0) {
            return false;
        }
    }
    return true;
}

function list_candidate_question_json_files_php(): array
{
    $root = get_app_root();
    $parentRoot = dirname($root);
    $parent2 = dirname($root, 2);
    $configured = trim((string) get_config_value('QUESTIONS_JSON_PATH', ''));

    $candidates = [];
    if ($configured !== '') {
        $candidates[] = ($configured[0] === '/') ? $configured : ($root . '/' . ltrim($configured, '/'));
    }

    foreach ([
        $parentRoot . '/data/questions.json',
        $parentRoot . '/questions.json',
        $parent2 . '/almeharconstruction.com/public_html/data/questions.json',
        $parent2 . '/almeharconstruction.com/public_html/questions.json',
        $root . '/resources/questions.json',
        $root . '/resources/Alevel/questions.json',
        $root . '/data/questions.json',
        $root . '/questions.json',
    ] as $path) {
        $candidates[] = $path;
    }

    foreach ([$parentRoot, $parent2] as $domainsBase) {
        $matches = @glob($domainsBase . '/*/public_html');
        if (is_array($matches)) {
            foreach ($matches as $m) {
                $candidates[] = $m . '/data/questions.json';
                $candidates[] = $m . '/questions.json';
            }
        }
    }

    foreach (get_resource_search_bases_php() as $base) {
        $candidates[] = $base . '/questions.json';
        $candidates[] = $base . '/Alevel/questions.json';
        $candidates[] = dirname($base) . '/questions.json';
        $candidates[] = dirname($base) . '/data/questions.json';
    }

    return array_values(array_unique($candidates));
}

function parse_question_asset_meta_php(string $fileName, string $relPath): array
{
    $stem = preg_replace('/\.[a-z0-9]+$/i', '', $fileName) ?? $fileName;
    $subject = '';
    if (preg_match('/(9701|9702|9709|9608|9618|9700|9708|9609|9706|9231)/', $stem . ' ' . $relPath, $subMatch) === 1) {
        $subject = $subMatch[1];
    }

    $sessChar = '';
    $yrShort = '';
    if (preg_match('/(?:^|[_-])([smw])(\d{2})(?:[_-]|$)/i', $stem, $sessMatch) === 1) {
        $sessChar = strtolower($sessMatch[1]);
        $yrShort = $sessMatch[2];
    }

    $normalizedStem = strtolower($stem);
    $normalizedStem = preg_replace('/^(?:q|ms|m|a)[_-]/', '', $normalizedStem) ?? $normalizedStem;
    $normalizedStem = preg_replace('/[_-](?:qp|ms)[_-]/', '_', $normalizedStem) ?? $normalizedStem;
    $normalizedStem = preg_replace('/[_-](?:qp|ms)$/', '', $normalizedStem) ?? $normalizedStem;
    $normalizedStem = preg_replace('/[^a-z0-9]+/', '_', $normalizedStem) ?? $normalizedStem;
    $normalizedStem = trim($normalizedStem, '_');

    $tokens = array_values(array_filter(explode('_', $normalizedStem), static function (string $t): bool {
        return $t !== '';
    }));

    $paper = '';
    $variant = '';
    $qnum = '';

    $syy = ($sessChar !== '' && $yrShort !== '') ? ($sessChar . $yrShort) : '';
    $syyIdx = ($syy !== '') ? array_search($syy, $tokens, true) : false;
    if ($syyIdx !== false) {
        $after = array_values(array_filter(array_slice($tokens, $syyIdx + 1), static function (string $t): bool {
            return $t !== 'qp' && $t !== 'ms';
        }));
        if (count($after) >= 1) {
            if (preg_match('/^\d{2}$/', $after[0]) === 1) {
                $paper = $after[0][0];
                $variant = $after[0][1];
                if (count($after) >= 2) {
                    $qnum = preg_replace('/^q(?=\d)/i', '', implode('_', array_slice($after, 1))) ?? '';
                }
            } elseif (preg_match('/^\d$/', $after[0]) === 1) {
                $paper = $after[0];
                if (count($after) >= 2) {
                    $qnum = preg_replace('/^q(?=\d)/i', '', implode('_', array_slice($after, 1))) ?? '';
                }
            }
        }
    }

    if ($paper === '' && count($tokens) >= 2) {
        for ($i = 1, $len = count($tokens); $i < $len; $i++) {
            if (preg_match('/^[1-6][1-9]$/', $tokens[$i]) === 1) {
                $paper = $tokens[$i][0];
                $variant = $tokens[$i][1];
                if ($qnum === '' && $i + 1 < $len) {
                    $qnum = preg_replace('/^q(?=\d)/i', '', implode('_', array_slice($tokens, $i + 1))) ?? '';
                }
                break;
            }
        }
    }

    $pv = $paper . $variant;
    $paperCode = ($subject !== '' && $syy !== '' && $pv !== '')
        ? ($subject . '_' . $syy . '_' . $pv)
        : (($subject !== '' && $syy !== '') ? ($subject . '_' . $syy) : $stem);
    $canonicalKey = ($subject !== '' && $syy !== '' && $pv !== '' && $qnum !== '')
        ? ($subject . '_' . $syy . '_' . $pv . '_' . $qnum)
        : '';
    $qnumBase = preg_replace('/[a-z]+$/i', '', $qnum) ?? $qnum;
    $baseQuestionKey = ($subject !== '' && $syy !== '' && $pv !== '' && $qnumBase !== '' && $qnumBase !== $qnum)
        ? ($subject . '_' . $syy . '_' . $pv . '_' . $qnumBase)
        : '';

    return [
        'subject' => $subject,
        'sessChar' => $sessChar,
        'yrShort' => $yrShort,
        'paper' => $paper,
        'variant' => $variant,
        'qnum' => $qnum,
        'paperCode' => $paperCode,
        'canonicalKey' => $canonicalKey,
        'normalizedStem' => $normalizedStem,
        'baseQuestionKey' => $baseQuestionKey,
    ];
}

function infer_topic_from_subfolder_php(string $relPath): string
{
    $parts = array_values(array_filter(explode('/', $relPath), static function (string $p): bool {
        return $p !== '';
    }));
    if (count($parts) <= 1) {
        return 'Unclassified';
    }
    for ($i = count($parts) - 2; $i >= 0; $i--) {
        $folder = trim($parts[$i]);
        if ($folder === '') {
            continue;
        }
        if (
            preg_match('/^(questions|mark_schemes|mark schemes|question_papers|question papers|examiner reports|grade thresholds|inserts|confidential instructions|alevel|resources|summer|winter|spring|specimen|may|june|oct|nov|feb|mar|9701|9702|9709|9608|9618|9700|9708|9609|9706|9231)$/i', $folder) === 1
            || preg_match('/^\d{4}[_-][a-z ]+$/i', $folder) === 1
        ) {
            continue;
        }
        if (preg_match('/^(19\d{2}|20\d{2}|paper\s*\d+|p\d+)$/i', $folder) === 1) {
            continue;
        }
        return preg_replace('/[_-]+/', ' ', $folder) ?? $folder;
    }
    return 'Unclassified';
}

function walk_image_files_php(string $dirPath, int $maxFiles = 200000): array
{
    $allowedExts = ['png', 'jpg', 'jpeg', 'webp', 'gif'];
    $results = [];
    if (!is_dir($dirPath)) {
        return $results;
    }

    try {
        $dirIter = new RecursiveDirectoryIterator(
            $dirPath,
            FilesystemIterator::SKIP_DOTS
        );
        $filterIter = new RecursiveCallbackFilterIterator(
            $dirIter,
            static function ($current): bool {
                $name = $current->getFilename();
                if ($name === '' || $name[0] === '.' || $current->isLink()) {
                    return false;
                }
                return true;
            }
        );
        $iter = new RecursiveIteratorIterator($filterIter, RecursiveIteratorIterator::LEAVES_ONLY);
        $iter->setMaxDepth(8);
        foreach ($iter as $fileInfo) {
            if (count($results) >= $maxFiles) {
                break;
            }
            if (!$fileInfo->isFile()) {
                continue;
            }
            $name = $fileInfo->getFilename();
            $ext = strtolower((string) pathinfo($name, PATHINFO_EXTENSION));
            if (!in_array($ext, $allowedExts, true)) {
                continue;
            }
            $abs = $fileInfo->getPathname();
            $rel = ltrim(str_replace('\\', '/', substr($abs, strlen($dirPath))), '/');
            if ($rel === '') {
                continue;
            }
            $results[] = ['rel' => $rel, 'name' => $name];
        }
    } catch (Throwable $e) {
        return $results;
    }

    return $results;
}

function scan_questions_from_resources_php(bool $forceRefresh = false): array
{
    $roots = get_alevel_resource_dirs_php();
    if (count($roots) === 0) {
        return ['questions' => [], 'scanned' => false];
    }

    $cacheFile = get_store_dir() . '/questions-scan-index.json';
    $rootSig = implode('|', $roots);
    $now = time();

    if (!$forceRefresh && is_file($cacheFile)) {
        $rawCache = @file_get_contents($cacheFile);
        $cached = is_string($rawCache) ? json_decode($rawCache, true) : null;
        if (
            is_array($cached) &&
            ($cached['rootSig'] ?? '') === $rootSig &&
            isset($cached['generatedAt']) &&
            ($now - (int) $cached['generatedAt']) < 300 &&
            isset($cached['questions']) &&
            is_array($cached['questions'])
        ) {
            return ['questions' => $cached['questions'], 'scanned' => count($cached['questions']) > 0];
        }
    }

    $questionDirs = [];
    $msDirs = [];

    foreach ($roots as $alevelRoot) {
        $entries = @scandir($alevelRoot);
        if (!is_array($entries)) {
            continue;
        }
        foreach ($entries as $entry) {
            if ($entry === '.' || $entry === '..' || $entry[0] === '.') {
                continue;
            }
            $absSub = $alevelRoot . '/' . $entry;
            if (!is_dir($absSub)) {
                continue;
            }
            $lower = strtolower($entry);
            if ($lower === 'questions') {
                $questionDirs[] = ['dir' => $absSub, 'subdirName' => $entry];
            } elseif ($lower === 'mark_schemes' || $lower === 'mark schemes') {
                $msDirs[] = ['dir' => $absSub, 'subdirName' => $entry];
            }
        }
    }

    $msByKey = [];
    $msByBaseName = [];

    foreach ($msDirs as $entry) {
        foreach (walk_image_files_php($entry['dir']) as $file) {
            $resourcePath = 'resources/Alevel/' . $entry['subdirName'] . '/' . $file['rel'];
            $meta = parse_question_asset_meta_php($file['name'], $file['rel']);
            if ($meta['canonicalKey'] !== '' && !isset($msByKey[$meta['canonicalKey']])) {
                $msByKey[$meta['canonicalKey']] = $resourcePath;
            }
            if ($meta['normalizedStem'] !== '' && !isset($msByKey[$meta['normalizedStem']])) {
                $msByKey[$meta['normalizedStem']] = $resourcePath;
            }
            $msByBaseName[strtolower($file['name'])] = $resourcePath;
        }
    }

    $seenIds = [];
    $collected = [];

    foreach ($questionDirs as $entry) {
        foreach (walk_image_files_php($entry['dir']) as $file) {
            $meta = parse_question_asset_meta_php($file['name'], $file['rel']);
            if ($meta['subject'] === '') {
                continue;
            }

            $resourcePath = 'resources/Alevel/' . $entry['subdirName'] . '/' . $file['rel'];
            $lowerName = strtolower($file['name']);
            $swappedMsName = preg_replace('/^q_/', 'ms_', $lowerName) ?? $lowerName;
            $swappedMName = preg_replace('/^q_/', 'm_', $lowerName) ?? $lowerName;

            $msPath = '';
            if ($meta['canonicalKey'] !== '' && isset($msByKey[$meta['canonicalKey']])) {
                $msPath = $msByKey[$meta['canonicalKey']];
            } elseif ($meta['normalizedStem'] !== '' && isset($msByKey[$meta['normalizedStem']])) {
                $msPath = $msByKey[$meta['normalizedStem']];
            } elseif ($meta['baseQuestionKey'] !== '' && isset($msByKey[$meta['baseQuestionKey']])) {
                $msPath = $msByKey[$meta['baseQuestionKey']];
            } elseif (isset($msByBaseName[$swappedMsName])) {
                $msPath = $msByBaseName[$swappedMsName];
            } elseif (isset($msByBaseName[$swappedMName])) {
                $msPath = $msByBaseName[$swappedMName];
            } elseif (isset($msByBaseName[$lowerName])) {
                $msPath = $msByBaseName[$lowerName];
            }

            $id = $meta['canonicalKey'] !== ''
                ? $meta['canonicalKey']
                : ($meta['normalizedStem'] !== '' ? $meta['normalizedStem'] : $file['name']);
            if (isset($seenIds[$id])) {
                continue;
            }
            $seenIds[$id] = true;

            $qNumeric = 999;
            if (preg_match('/^(\d+)/', $meta['qnum'], $qm) === 1) {
                $qNumeric = (int) $qm[1];
            }

            $item = [
                'id' => $id,
                'subject_code' => $meta['subject'],
                'paper_code' => $meta['paperCode'],
                'topic' => infer_topic_from_subfolder_php($file['rel']),
                'q_image_path' => $resourcePath,
                '_sortYear' => $meta['yrShort'] !== '' ? (int) ('20' . $meta['yrShort']) : 0,
                '_sortQ' => $qNumeric,
            ];
            if ($meta['paper'] !== '') {
                $item['paper'] = $meta['paper'];
                $item['paper_no'] = $meta['paper'];
            }
            if ($msPath !== '') {
                $item['ms_image_path'] = $msPath;
            }
            $collected[] = $item;
        }
    }

    usort($collected, static function (array $a, array $b): int {
        if ($b['_sortYear'] !== $a['_sortYear']) {
            return $b['_sortYear'] <=> $a['_sortYear'];
        }
        $pCmp = strcmp((string) ($a['paper_code'] ?? ''), (string) ($b['paper_code'] ?? ''));
        if ($pCmp !== 0) {
            return $pCmp;
        }
        return $a['_sortQ'] <=> $b['_sortQ'];
    });

    $clean = [];
    foreach ($collected as $item) {
        unset($item['_sortYear'], $item['_sortQ']);
        $clean[] = $item;
    }

    if (count($clean) > 0) {
        @file_put_contents(
            $cacheFile,
            json_encode([
                'generatedAt' => $now,
                'rootSig' => $rootSig,
                'questions' => $clean,
            ], JSON_UNESCAPED_SLASHES),
            LOCK_EX
        );
    }

    return ['questions' => $clean, 'scanned' => count($clean) > 0];
}

function extract_question_paper_number_php(array $q): string
{
    if (isset($q['paper']) && trim((string) $q['paper']) !== '') {
        return trim((string) $q['paper']);
    }
    if (isset($q['paper_no']) && trim((string) $q['paper_no']) !== '') {
        return trim((string) $q['paper_no']);
    }
    $pCode = (string) ($q['paper_code'] ?? '');
    if (preg_match('/_(\d)\d?$/', $pCode, $matches) === 1) {
        return $matches[1];
    }
    return '';
}

function filter_questions_php(array $data, string $subjectCode, string $component, array $topicsFilter, array $allowedComponents = []): array
{
    $hasTopicFilter = count($topicsFilter) > 0;
    $allowedCompSet = ($component === 'all' && count($allowedComponents) > 0)
        ? array_flip($allowedComponents)
        : null;

    return array_values(array_filter($data, static function ($q) use ($subjectCode, $component, $topicsFilter, $hasTopicFilter, $allowedCompSet): bool {
        if (!is_array($q) || !isset($q['subject_code']) || (string) $q['subject_code'] !== (string) $subjectCode) {
            return false;
        }

        if ($hasTopicFilter) {
            $qTopic = strtolower(trim((string) ($q['topic'] ?? '')));
            if (!isset($topicsFilter[$qTopic])) {
                return false;
            }
        }

        if ($component !== 'all') {
            return extract_question_paper_number_php($q) === (string) $component;
        }

        if ($allowedCompSet !== null) {
            $paperNum = extract_question_paper_number_php($q);
            if ($paperNum !== '' && !isset($allowedCompSet[$paperNum])) {
                return false;
            }
        }

        return true;
    }));
}

$allQuestions = [];
$sourceMode = 'none';
$sampleFallback = null;

foreach (list_candidate_question_json_files_php() as $candidate) {
    if (!@is_file($candidate)) {
        continue;
    }
    $raw = @file_get_contents($candidate);
    $parsed = is_string($raw) ? json_decode($raw, true) : null;
    if (!is_array($parsed)) {
        continue;
    }
    if (is_sample_only_questions_dataset($parsed)) {
        if ($sampleFallback === null) {
            $sampleFallback = $parsed;
        }
        continue;
    }
    $allQuestions = $parsed;
    $sourceMode = 'dataset';
    break;
}

if ($sourceMode === 'none') {
    $scanRes = scan_questions_from_resources_php($refresh);
    if ($scanRes['scanned']) {
        $allQuestions = $scanRes['questions'];
        $sourceMode = 'directory_scan';
    } elseif ($sampleFallback !== null) {
        $allQuestions = $sampleFallback;
        $sourceMode = 'sample';
    }
}

$allQuestions = hydrate_questions_with_mcq_answers_php($allQuestions);

if ($sourceMode === 'none') {
    send_json(200, [
        'questions' => [],
        'datasetAvailable' => false,
        'sourceMode' => 'none',
        'availableSubjects' => [],
        'availableTopics' => [],
        'topicCounts' => new stdClass(),
        'totalForSubject' => 0,
        'totalMatched' => 0,
        'withMarkSchemeCount' => 0,
        'message' => 'No questions.json or question PNGs found in resources/Alevel/questions.',
    ]);
}

$subjectSet = [];
foreach ($allQuestions as $q) {
    if (is_array($q) && isset($q['subject_code']) && (string) $q['subject_code'] !== '') {
        $subjectSet[(string) $q['subject_code']] = true;
    }
}
$availableSubjects = array_map('strval', array_keys($subjectSet));
sort($availableSubjects, SORT_STRING);

$subjectQuestions = filter_questions_php($allQuestions, $subjectCode, 'all', [], $allowedComponents);
$componentQuestions = filter_questions_php($allQuestions, $subjectCode, $component, [], $allowedComponents);

$topicCounts = [];
$topicMsCounts = [];
foreach ($componentQuestions as $q) {
    if (!is_array($q)) {
        continue;
    }
    $t = trim((string) ($q['topic'] ?? ''));
    if ($t !== '') {
        $topicCounts[$t] = ($topicCounts[$t] ?? 0) + 1;
        if (!empty($q['ms_image_path']) || is_valid_mcq_option_php($q['answer'] ?? null)) {
            $topicMsCounts[$t] = ($topicMsCounts[$t] ?? 0) + 1;
        }
    }
}
$availableTopics = array_keys($topicCounts);
usort($availableTopics, static function (string $a, string $b): int {
    $aUn = strcasecmp($a, 'Unclassified') === 0;
    $bUn = strcasecmp($b, 'Unclassified') === 0;
    if ($aUn !== $bUn) {
        return $aUn ? 1 : -1;
    }
    return strcasecmp($a, $b);
});

$filtered = filter_questions_php($allQuestions, $subjectCode, $component, $topicsFilter, $allowedComponents);
$withMsCount = 0;
foreach ($filtered as $q) {
    if (is_array($q) && (!empty($q['ms_image_path']) || is_valid_mcq_option_php($q['answer'] ?? null))) {
        $withMsCount++;
    }
}

$outputQuestions = [];
if (!$summaryOnly) {
    if ($limit > 0 && count($filtered) > $limit) {
        if ($selectionMode === 'unseen') {
            $store = read_store_readonly();
            $uData = $store['userData'][$session['userId']] ?? [];
            $completedList = isset($uData['completed_questions']) && is_array($uData['completed_questions'])
                ? $uData['completed_questions']
                : [];
            $doneMap = [];
            foreach ($completedList as $cid) {
                $doneMap[(string) $cid] = true;
            }
            $unseen = [];
            $seen = [];
            foreach ($filtered as $q) {
                $qid = isset($q['id']) ? (string) $q['id'] : '';
                if ($qid !== '' && isset($doneMap[$qid])) {
                    $seen[] = $q;
                } else {
                    $unseen[] = $q;
                }
            }
            shuffle($unseen);
            if (count($unseen) >= $limit) {
                $outputQuestions = array_slice($unseen, 0, $limit);
            } else {
                shuffle($seen);
                $outputQuestions = array_slice(array_merge($unseen, $seen), 0, $limit);
            }
        } else {
            $pool = $filtered;
            shuffle($pool);
            $outputQuestions = array_slice($pool, 0, $limit);
        }
    } else {
        $outputQuestions = $filtered;
    }
}

$payloadOut = [
    'questions' => $outputQuestions,
    'datasetAvailable' => true,
    'sourceMode' => $sourceMode,
    'availableSubjects' => $availableSubjects,
    'availableTopics' => $availableTopics,
    'topicCounts' => count($topicCounts) > 0 ? $topicCounts : new stdClass(),
    'topicMsCounts' => count($topicMsCounts) > 0 ? $topicMsCounts : new stdClass(),
    'totalForSubject' => count($subjectQuestions),
    'totalMatched' => count($filtered),
    'withMarkSchemeCount' => $withMsCount,
];

if ($includeIdMap) {
    $idTopics = [];
    foreach ($subjectQuestions as $q) {
        if (!is_array($q) || empty($q['id'])) {
            continue;
        }
        $t = trim((string) ($q['topic'] ?? ''));
        if ($t !== '') {
            $idTopics[(string) $q['id']] = $t;
        }
    }
    $payloadOut['idTopics'] = count($idTopics) > 0 ? $idTopics : new stdClass();
}

send_json(200, $payloadOut);
