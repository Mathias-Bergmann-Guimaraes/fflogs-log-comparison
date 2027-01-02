// Each function here ties a raw .graphql query string to its codegen-generated types.
// The ?raw Vite suffix imports the file as a plain string at build time — no GraphQL client needed.
// Queries that also ask for rateLimitData keep the store's quota current without a request of their own.
// To add a new query: create a .graphql file, run `npm run codegen`, then add a typed wrapper here.

import { query } from '@/api/fflogs'
import type { RateLimitData } from '@/types/fflogs'
import type {
  ReportMetaQuery,
  ReportMetaQueryVariables,
  ReportFightEventsQuery,
  ReportFightEventsQueryVariables,
  ReportPlayerSummaryQuery,
  ReportPlayerSummaryQueryVariables,
  TopPlayersQueryVariables,
  TopPlayersQuery,
  ReportPlayerDetailsQueryVariables,
  ReportPlayerDetailsQuery,
  ReportPlayerGraphQueryVariables,
  ReportPlayerGraphQuery,
  CharacterParsesQuery,
  CharacterParsesQueryVariables,
  CharacterRecentReportsQuery,
  CharacterRecentReportsQueryVariables,
  CharacterUltimateKillsQuery,
  CharacterUltimateKillsQueryVariables,
  EncountersQuery,
  LoggedReportFragment,
  ReportPlayerCastsQuery,
  ReportPlayerCastsQueryVariables,
  ReportDeathsQuery,
  ReportDeathsQueryVariables,
  ReportHitsQuery,
  ReportHitsQueryVariables,
  ReportEmboldenQuery,
  ReportEmboldenQueryVariables,
  ReportRedMageQuery,
  ReportRedMageQueryVariables,
} from '@/api/__generated__/graphql'

import reportMetaGql from '@/api/queries/reportMeta.graphql?raw'
import reportFightEvents from '@/api/queries/reportFightEvents.graphql?raw'
import reportPlayerSummary from '@/api/queries/reportPlayerSummary.graphql?raw'
import worldDataTopPlayers from '@/api/queries/worldDataTopPlayers.graphql?raw'
import reportPlayerByJob from '@/api/queries/reportPlayerDetails.graphql?raw'
import reportPlayerGraph from '@/api/queries/reportPlayerGraph.graphql?raw'
import reportPlayerCasts from '@/api/queries/reportPlayerCasts.graphql?raw'
import reportDeaths from '@/api/queries/reportDeaths.graphql?raw'
import reportHits from '@/api/queries/reportHits.graphql?raw'
import reportEmbolden from '@/api/queries/reportEmbolden.graphql?raw'
import reportRedMage from '@/api/queries/reportRedMage.graphql?raw'
import characterParses from '@/api/queries/characterParses.graphql?raw'
import characterRecentReports from '@/api/queries/characterRecentReports.graphql?raw'
import loggedReport from '@/api/queries/loggedReport.graphql?raw'
import worldDataEncounters from '@/api/queries/worldDataEncounters.graphql?raw'
import characterUltimateKills from '@/api/queries/characterUltimateKills.graphql?raw'

export function fetchReportMeta(token: string, variables: ReportMetaQueryVariables) {
  return query<ReportMetaQuery, ReportMetaQueryVariables>(token, reportMetaGql, variables)
}

// fetchReportData returns paginated damage events — use fetchAllEvents in the store to collect all pages
export function fetchReportFightEvents(token: string, variables: ReportFightEventsQueryVariables) {
  return query<ReportFightEventsQuery, ReportFightEventsQueryVariables>(token, reportFightEvents, variables)
}

export function fetchReportPlayerSummary(token: string, variables: ReportPlayerSummaryQueryVariables) {
  return query<ReportPlayerSummaryQuery, ReportPlayerSummaryQueryVariables>(token, reportPlayerSummary, variables)
}

export function fetchRedMage(token: string, variables: ReportRedMageQueryVariables) {
  return query<ReportRedMageQuery, ReportRedMageQueryVariables>(token, reportRedMage, variables)
}

export function fetchDeaths(token: string, variables: ReportDeathsQueryVariables) {
  return query<ReportDeathsQuery, ReportDeathsQueryVariables>(token, reportDeaths, variables)
}

export function fetchHits(token: string, variables: ReportHitsQueryVariables) {
  return query<ReportHitsQuery, ReportHitsQueryVariables>(token, reportHits, variables)
}

export function fetchEmbolden(token: string, variables: ReportEmboldenQueryVariables) {
  return query<ReportEmboldenQuery, ReportEmboldenQueryVariables>(token, reportEmbolden, variables)
}

export function fetchTopPlayers(token: string, variables: TopPlayersQueryVariables) {
  return query<TopPlayersQuery, TopPlayersQueryVariables>(token, worldDataTopPlayers, variables)
}

export function fetchPlayerDetails(token: string, variables: ReportPlayerDetailsQueryVariables) {
  return query<ReportPlayerDetailsQuery, ReportPlayerDetailsQueryVariables>(token, reportPlayerByJob, variables)
}

export function fetchPlayerGraph(token: string, variables: ReportPlayerGraphQueryVariables) {
  return query<ReportPlayerGraphQuery, ReportPlayerGraphQueryVariables>(token, reportPlayerGraph, variables)
}

// One player's casts and gear rates. A page holds 10000 events, far more than anyone casts in a fight.
export function fetchPlayerCasts(token: string, variables: ReportPlayerCastsQueryVariables) {
  return query<ReportPlayerCastsQuery, ReportPlayerCastsQueryVariables>(token, reportPlayerCasts, variables)
}

export function fetchCharacterRecentReports(token: string, variables: CharacterRecentReportsQueryVariables) {
  return query<CharacterRecentReportsQuery, CharacterRecentReportsQueryVariables>(token, characterRecentReports, variables)
}

// Several reports in one request, each under an alias (r0, r1, ...). One that can't be seen (any more) is null.
export function fetchLoggedReports(token: string, codes: string[]) {
  const variables = codes.map((_, i) => `$c${i}: String!`).join(', ')
  const reports = codes.map((_, i) => `r${i}: report(code: $c${i}) { ...LoggedReport }`).join('\n')
  return query<{ rateLimitData: RateLimitData; reportData: Record<string, LoggedReportFragment | null> }>(
    token,
    `query LoggedReports(${variables}) {
      rateLimitData { limitPerHour pointsSpentThisHour pointsResetIn }
      reportData { ${reports} }
    }
    ${loggedReport}`,
    Object.fromEntries(codes.map((code, i) => [`c${i}`, code])),
    { missingAsNull: true },
  )
}

export function fetchCharacterParses(token: string, variables: CharacterParsesQueryVariables) {
  return query<CharacterParsesQuery, CharacterParsesQueryVariables>(token, characterParses, variables)
}

export function fetchEncounters(token: string) {
  return query<EncountersQuery>(token, worldDataEncounters)
}

// Each alias (e<encounter id>) is that encounter's encounterRankings JSON, whose totalKills is what's used
export function fetchCharacterUltimateKills(token: string, variables: CharacterUltimateKillsQueryVariables) {
  return query<CharacterUltimateKillsQuery, CharacterUltimateKillsQueryVariables>(token, characterUltimateKills, variables)
}
