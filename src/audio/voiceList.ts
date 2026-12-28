// Where the recorded voices are. Test2 and Test3 have no recordings of their own (130 MB each: too much for the site)
// and use the ones of /test/.

export interface VoiceList {
  /** The folder, ending in "/". */
  base: string;
  files: Record<string, string>;
}

/** The first list that answers; null: no recordings (offline and not saved, or a copy without any). */
export async function findVoiceList(): Promise<VoiceList | null> {
  for (const base of ["./audio/voice/", "../test/audio/voice/"]) {
    try {
      // Always the newest list: a kept older one lacks the lines reworded since, and those
      // fell back to the device's voice.
      const res = await fetch(`${base}manifest.json`, { cache: "no-store" });
      if (res.ok) return { base, files: await res.json() };
    } catch {
      /* try the next place */
    }
  }
  return null;
}
