/** Runs the jobs a few at a time, reporting each finish; rejects on the first failure. */
export async function runJobs(jobs: (() => Promise<void>)[], onProgress: (p: { done: number; total: number }) => void, concurrency: number): Promise<void> {
  let done = 0;
  let next = 0;
  onProgress({ done, total: jobs.length });
  const worker = async () => {
    while (next < jobs.length) {
      await jobs[next++]();
      onProgress({ done: ++done, total: jobs.length });
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, jobs.length) }, worker));
}
