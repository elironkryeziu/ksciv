// sources.json: every dataset with year and licence, what is estimated and what is missing (shown in the Almanac).
export interface SourcesFile {
  sources: { id: string; name: string; publisher: string; year: string; licence: string; url: string; used: string; usedSq?: string }[];
  estimated: string[];
  missing: string[];
  estimatedSq?: string[];
  missingSq?: string[];
}
