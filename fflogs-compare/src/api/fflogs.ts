// FFLogs v2 uses GraphQL over a plain HTTP POST — no GraphQL client library needed.
const API_URL = 'https://www.fflogs.com/api/v2/client'

// FF Logs answered that there's nothing to see: deleted, private or hidden. Unlike a failed request, what's kept of it has to go.
export class NotVisibleError extends Error {}
const isRefusal = ({ message }: { message: string }) => /does not exist|permission|private/i.test(message)

// missingAsNull: for a query of several things, where one that can't be seen is null instead of failing them all
export async function query<TData, TVariables extends Record<string, unknown> = Record<string, unknown>>(
  token: string,
  gql: string,
  variables?: TVariables,
  { missingAsNull = false } = {},
): Promise<TData> {
  const res = await fetch(API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`,
    },
    body: JSON.stringify({ query: gql, variables: variables ?? {} }),
  })

  if (res.status === 429) throw new Error('FF Logs rate limit reached. Try again when the hourly points reset')
  if (!res.ok) throw new Error(`FF Logs API request failed (${res.status})`)

  const json = await res.json()

  // GraphQL always returns HTTP 200 even on errors — actual errors are in the body
  const errors: { message: string }[] = json.errors ?? []
  const failure = errors.find((e) => !isRefusal(e))
  if (failure) throw new Error(failure.message)
  if (errors[0] && !(missingAsNull && json.data)) throw new NotVisibleError(errors[0].message)

  return json.data
}
