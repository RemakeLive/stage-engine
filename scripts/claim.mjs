import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'

// Commands are data from the event file, never interpolated into shell or JS.
export async function claim({ action, issue, comment }, request) {
  if (action !== 'created' || !issue || issue.pull_request || issue.state !== 'open') return 'ignored'
  if (comment?.user?.type !== 'User' || comment.body.trim() !== '/claim') return 'ignored'
  const { login, id } = comment.user
  const path = '/issues/' + issue.number
  // Other claim jobs may have completed while this one was waiting.
  const current = await request(path)
  if (current.pull_request || current.state !== 'open' || current.assignees.length) return 'unavailable'
  const result = await request(path + '/assignees', { assignees: [login] })
  // GitHub can silently skip an ineligible assignee.
  if (!result.assignees.some(user => user.id === id)) throw new Error('GitHub did not assign the commenter')
  return 'assigned'
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { GITHUB_API_URL, GITHUB_REPOSITORY, GITHUB_TOKEN, GITHUB_EVENT_PATH } = process.env
  const payload = JSON.parse(await readFile(GITHUB_EVENT_PATH, 'utf8'))
  const result = await claim(payload, async (path, body) => {
    const response = await fetch(GITHUB_API_URL + '/repos/' + GITHUB_REPOSITORY + path, {
      method: body ? 'POST' : 'GET',
      headers: { authorization: 'Bearer ' + GITHUB_TOKEN, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
    if (!response.ok) throw new Error('GitHub returned HTTP ' + response.status)
    return response.json()
  })
  console.log(result)
}
