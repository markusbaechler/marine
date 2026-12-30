import { currentExposureLabel, difficultyLabel, diveSiteTypeLabel, type DiveEntry, type DiveSite } from './diveSites'
import type { Lang } from './i18n'

export function siteDifficultyText(site: DiveSite, lang: Lang): string {
  return site.difficultyKnown === false ? (lang === 'de' ? 'Level unbekannt' : 'Level unknown') : difficultyLabel(site.difficulty, lang)
}
export function siteCurrentText(site: DiveSite, lang: Lang): string {
  return site.currentKnown === false ? (lang === 'de' ? 'Strömung unbekannt' : 'Current unknown') : currentExposureLabel(site.currentExposure, lang)
}
export function siteTypeText(site: DiveSite, lang: Lang): string {
  return site.siteTypeKnown === false ? (lang === 'de' ? 'Tauchplatz' : 'Dive site') : diveSiteTypeLabel(site.siteType, lang)
}
export function siteDepthText(site: DiveSite, lang: Lang): string {
  return site.depthKnown === false ? (lang === 'de' ? 'Tiefe unbekannt' : 'Depth unknown') : site.depthRange
}
export function entryText(entry: DiveEntry, lang: Lang): string {
  if (entry === 'boat+shore') return lang === 'de' ? 'Boot & Ufer' : 'Boat & shore'
  if (entry === 'boat') return lang === 'de' ? 'Einstieg: Boot' : 'Entry: boat'
  return lang === 'de' ? 'Einstieg: Ufer' : 'Entry: shore'
}
