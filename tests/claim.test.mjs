import test from 'node:test'
import assert from 'node:assert/strict'
import { claim } from '../scripts/claim.mjs'

const user = { type: 'User', id: 12, login: 'artist' }
const issue = { number: 35, state: 'open', assignees: [] }
const comment = { user, body: '/claim' }
const event = { action: 'created', issue, comment }

test('only a new standalone command from a person on an open issue can call the API', async () => {
  for (const change of [
    { action: 'edited' },
    { issue: { ...issue, pull_request: {} } },
    { issue: { ...issue, state: 'closed' } },
    { comment: { ...comment, user: { ...user, type: 'Bot' } } },
    ...['/claim @someone', '/claim\nanything', '/claimant', 'Please /claim'].map(body => ({ comment: { user, body } })),
  ]) assert.equal(await claim({ ...event, ...change }, assert.fail), 'ignored')
})

test('rechecks live state and preserves existing assignments, including on retries', async () => {
  for (const change of [{ state: 'closed' }, { assignees: [user] }, { assignees: [{ id: 42 }] }]) {
    assert.equal(await claim(event, async (path, body) => {
      assert.equal(path, '/issues/35')
      assert.equal(body, undefined)
      return { ...issue, ...change }
    }), 'unavailable')
  }
})

test('assigns only the commenter and checks the returned user ID', async () => {
  const calls = []
  assert.equal(await claim(event, async (path, body) => {
    calls.push([path, body])
    return body ? { assignees: [user] } : issue
  }), 'assigned')
  assert.deepEqual(calls, [['/issues/35', undefined], ['/issues/35/assignees', { assignees: ['artist'] }]])
  await assert.rejects(claim(event, async () => issue), /did not assign/)
})
