import fs from 'node:fs';
import path from 'node:path';

export interface RawQuestionRecord {
  id: string;
  subject_code: string | number;
  paper?: string | number;
  paper_no?: string | number;
  paper_code?: string;
  topic?: string;
  q_image_path?: string;
  ms_image_path?: string;
  answer?: string;
  answer_status?: string;
}

const IMAGE_MIME_TYPES: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.pdf': 'application/pdf',
};

export function findQuestionsFile(): string | null {
  const cwd = process.cwd();
  const candidates = [
    path.resolve(cwd, 'data/questions.json'),
    path.resolve(cwd, 'public/questions.json'),
    path.resolve(cwd, 'questions.json'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return candidate;
    }
  }
  return null;
}

export function filterQuestions(
  data: RawQuestionRecord[],
  subjectCode: string,
  component: string,
  topic: string
): RawQuestionRecord[] {
  return data.filter((q) => {
    if (q.subject_code === undefined || String(q.subject_code) !== String(subjectCode)) {
      return false;
    }

    if (topic !== 'all') {
      const qTopic = String(q.topic ?? '').trim().toLowerCase();
      if (qTopic !== topic.trim().toLowerCase()) {
        return false;
      }
    }

    if (component !== 'all') {
      if (q.paper !== undefined && String(q.paper) === String(component)) {
        return true;
      }
      if (q.paper_no !== undefined && String(q.paper_no) === String(component)) {
        return true;
      }
      const pCode = String(q.paper_code ?? '');
      const match = /_(\d)\d$/.exec(pCode);
      if (match) {
        return match[1] === String(component);
      }
      return false;
    }

    return true;
  });
}

export function resolveSafeResourceFile(
  requestedPath: string,
  allowedExtensions: readonly string[]
): { filepath: string; mimeType: string } | { error: string; status: number } {
  const sanitized = requestedPath.replace(/\0/g, '').replace(/^[/\\]+/, '');
  if (!sanitized || sanitized.includes('..')) {
    return { error: 'Invalid file path.', status: 400 };
  }

  const cwd = fs.realpathSync(process.cwd());
  const strippedPrefix = sanitized.replace(/^resources\/Alevel\//, '');
  const allowedRoots = [
    cwd,
    path.resolve(cwd, 'resources/Alevel'),
    path.resolve(cwd, 'public/resources/Alevel'),
    path.resolve(cwd, 'public'),
  ].filter((dir) => fs.existsSync(dir));

  const candidatePaths = [
    path.resolve(cwd, sanitized),
    path.resolve(cwd, 'resources/Alevel', sanitized),
    path.resolve(cwd, 'public', sanitized),
    path.resolve(cwd, 'public/resources/Alevel', strippedPrefix),
    path.resolve(cwd, strippedPrefix),
  ];

  let resolvedFile: string | null = null;
  for (const candidate of candidatePaths) {
    if (!fs.existsSync(candidate)) continue;
    const real = fs.realpathSync(candidate);
    const insideAllowedRoot = allowedRoots.some(
      (root) => real.startsWith(root + path.sep)
    );
    if (insideAllowedRoot && fs.statSync(real).isFile()) {
      resolvedFile = real;
      break;
    }
  }

  if (!resolvedFile) {
    return { error: 'Resource file not found on server.', status: 404 };
  }

  const ext = path.extname(resolvedFile).toLowerCase();
  if (!allowedExtensions.includes(ext) || !IMAGE_MIME_TYPES[ext]) {
    return { error: 'Unsupported file type.', status: 403 };
  }

  return { filepath: resolvedFile, mimeType: IMAGE_MIME_TYPES[ext] };
}
