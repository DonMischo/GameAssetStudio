// Builds started from the page or over MCP run one after the other (each one starts Blender), and are
// asked about by id.
import { build } from './build.mjs';

const jobs = new Map();
let queue = Promise.resolve();
let nextId = 1;

export function startBuild(recipe, options) {
  const id = `job${nextId++}`;
  const job = { id, state: 'queued', out: options.out, log: [], started: Date.now() };
  jobs.set(id, job);
  queue = queue.then(async () => {
    job.state = 'running';
    try {
      const done = await build(recipe, {
        ...options,
        onLine: (line) => {
          job.log.push(line);
          if (job.log.length > 40) job.log.shift();
        },
      });
      Object.assign(job, { state: 'done', report: done.report, findings: done.findings, files: done.files });
    } catch (e) {
      Object.assign(job, { state: 'failed', error: e.message, findings: e.findings ?? null });
    }
    job.ended = Date.now();
  });
  return job;
}

export const getJob = (id) => jobs.get(id) ?? null;
export const allJobs = () => [...jobs.values()];
export const summary = (job) => ({ jobId: job.id, state: job.state, out: job.out, error: job.error ?? null, seconds: job.ended ? +((job.ended - job.started) / 1000).toFixed(1) : null });
