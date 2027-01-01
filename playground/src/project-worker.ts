import { processProject, type ProjectJob } from './project-io.ts'

self.onmessage = async ({ data }: MessageEvent<ProjectJob>) => {
  try {
    self.postMessage({ result: await processProject(data) })
  } catch (error) {
    self.postMessage({ error: (error as Error).message })
  }
}
