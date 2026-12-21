import { describe, expect, it } from "vitest";
import {
  autoSplitLyricsToSlides,
  cleanStanzaDisplay,
  decodeVvMarkupToText,
  detectScriptFont,
  encodeSlidesToVvMarkup,
  extractSongMetadataFromLyrics,
  extractStanzaLabelFromSlide,
  resolveTanglishSongTitles,
  splitStanzasFromInput,
  tamilToTanglish,
} from "./lyrics";

describe("lyrics auto stanza splitting", () => {
  it("splits pasted lyrics separated by single blank lines or section headers", () => {
    const pasted =
      "Verse 1\nAmazing grace how sweet the sound\nThat saved a wretch like me\n\nChorus\nPraise God praise God\nForevermore";
    const stanzas = splitStanzasFromInput(pasted);
    expect(stanzas).toHaveLength(2);
    expect(cleanStanzaDisplay(stanzas[0], true)).toBe(
      "Amazing grace how sweet the sound\nThat saved a wretch like me"
    );
    expect(cleanStanzaDisplay(stanzas[1], true)).toBe("Praise God praise God\nForevermore");
  });

  it("splits unspaced labeled stanzas automatically", () => {
    const pasted =
      "[Verse 1]\nLine 1\nLine 2\n[Chorus]\nLine 3\nLine 4";
    const slides = autoSplitLyricsToSlides(pasted, "stanza", true);
    expect(slides).toEqual(["Line 1\nLine 2", "Line 3\nLine 4"]);
  });

  it("chunks by fixed line count inside each stanza without crossing stanza boundaries", () => {
    const pasted = "A1\nA2\nA3\n\nB1\nB2\nB3";
    const slides = autoSplitLyricsToSlides(pasted, "2");
    expect(slides).toEqual(["A1\nA2", "A3", "B1\nB2", "B3"]);
  });

  it("decodes legacy <BR>/<slide> markup cleanly and round-trips to canonical markup", () => {
    const legacy = "Line 1<BR>Line 2<slide>Line 3<BR>Line 4<slide>";
    expect(decodeVvMarkupToText(legacy)).toBe("Line 1\nLine 2\n\nLine 3\nLine 4");
    const reEncoded = encodeSlidesToVvMarkup(splitStanzasFromInput(decodeVvMarkupToText(legacy)));
    expect(reEncoded).toBe("Line 1<BR>Line 2<slide>Line 3<BR>Line 4");
  });
});

describe("song metadata and stanza label extraction", () => {
  it("extracts and strips explicit Title, Key, Author, and Song # headers", () => {
    const raw =
      "Title: Amazing Grace\nTitle 2: அருளின் வியப்பு\nKey: G\nAuthor: John Newton\nSong #: 45\n\n[Verse 1]\nAmazing grace how sweet the sound\nThat saved a wretch like me";
    const meta = extractSongMetadataFromLyrics(raw);
    expect(meta.title).toBe("Amazing Grace");
    expect(meta.title2).toBe("அருளின் வியப்பு");
    expect(meta.key).toBe("G");
    expect(meta.author).toBe("John Newton");
    expect(meta.songNumber).toBe("45");
    expect(meta.primaryFont).toBe("Cabin");
    expect(meta.titleSource).toBe("header");
    expect(meta.cleanedLyrics).toBe(
      "[Verse 1]\nAmazing grace how sweet the sound\nThat saved a wretch like me"
    );
  });

  it("promotes first sung line skipping stanza labels for English and Tamil Unicode", () => {
    const english = "[Verse 1]\n1. How great is our God\nSing with me\n\nChorus:\nHow great is our God";
    const engMeta = extractSongMetadataFromLyrics(english);
    expect(engMeta.title).toBe("How great is our God");
    expect(engMeta.songNumber).toBe("");
    expect(engMeta.primaryFont).toBe("Cabin");
    expect(engMeta.titleSource).toBe("first_line");

    const tamil =
      "Pallavi:\nஅற்புதர் இயேசு இரட்சகர்\nஎன்னைத் தேடி வந்தார்\n\nCharanam 1\nதுதி துதி துதி";
    const tamilSec = "Pallavi:\nArpudhar Yesu Ratchagar\nEnnai thedi vandhaar";
    const taMeta = extractSongMetadataFromLyrics(tamil, tamilSec);
    expect(taMeta.title).toBe("அற்புதர் இயேசு இரட்சகர்");
    expect(taMeta.title2).toBe("Arpudhar Yesu Ratchagar");
    expect(taMeta.primaryFont).toBe("Baloo Thambi");
    expect(taMeta.secondaryFont).toBe("Cabin");
  });

  it("extracts leading song numbers and auto-detects Malayalam script font", () => {
    const banner = extractSongMetadataFromLyrics(
      "Song 45 - Blessed Assurance\n\nVerse 1\nBlessed assurance Jesus is mine"
    );
    expect(banner.songNumber).toBe("45");
    expect(banner.title).toBe("Blessed Assurance");
    expect(banner.cleanedLyrics).toBe("Verse 1\nBlessed assurance Jesus is mine");

    const hashInline = extractSongMetadataFromLyrics("#12 Amazing grace how sweet the sound\nThat saved me");
    expect(hashInline.songNumber).toBe("12");
    expect(hashInline.title).toBe("Amazing grace how sweet the sound");
    expect(hashInline.cleanedLyrics).toBe("Amazing grace how sweet the sound\nThat saved me");

    expect(detectScriptFont("യേശുവേ എൻ രക്ഷകാ")).toBe("Baloo Chettan 2");
    expect(detectScriptFont("கர்த்தர் என் மேய்ப்பர்")).toBe("Baloo Thambi");
    expect(detectScriptFont("Amazing Grace")).toBe("Cabin");
  });

  it("extracts clean stanza badges from raw slide text", () => {
    expect(extractStanzaLabelFromSlide("[Chorus]\nPraise Him")).toBe("Chorus");
    expect(extractStanzaLabelFromSlide("verse 1:\nLine 1")).toBe("Verse 1");
    expect(extractStanzaLabelFromSlide("pre-chorus\nBuild up")).toBe("Pre-Chorus");
    expect(extractStanzaLabelFromSlide("PALLAVI:\nTamil line")).toBe("Pallavi");
    expect(extractStanzaLabelFromSlide("2. Second verse line")).toBe("Verse 2");
    expect(extractStanzaLabelFromSlide("Just lyrics")).toBeNull();
  });

  it("converts Tamil song titles to Tanglish and keeps Tamil in title2", () => {
    expect(tamilToTanglish("என் இயேசுவே")).toBe("en iyaesuvae");
    expect(tamilToTanglish("சந்தோஷம்")).toBe("santhoosham");
    const resolved = resolveTanglishSongTitles("என் இயேசுவே", "");
    expect(resolved.title).toBe("En Iyaesuvae");
    expect(resolved.title2).toBe("என் இயேசுவே");
    const withLatinSecondary = resolveTanglishSongTitles(
      "அற்புதர் இயேசு இரட்சகர்",
      "Arpudhar Yesu Ratchagar"
    );
    expect(withLatinSecondary.title).toBe("Arpudhar Yesu Ratchagar");
    expect(withLatinSecondary.title2).toBe("அற்புதர் இயேசு இரட்சகர்");
  });
});
