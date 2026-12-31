# COZMC independent website review — R1

**Verdict: keep the direction; revise the listed inconsistencies; do not treat this as release sign-off.**

This is a screenshot- and document-based review of the uploaded `chatgpt-pack.zip`. It is not a review of the future ZIP Claude is preparing, not an execution of the branch and not an inspection of the current live website. The package names branch `claude/gallant-rubin-ww42tc`, but provides no exact commit SHA. Its source date is 31 December 2026; the review conversation is 30 December 2026 in America/Detroit. These dates can span the UTC/local day boundary; no deployment date is inferred.

Input archive SHA-256: `a2b10277596656d19bf023a79dac51f59a5b19f7a9d445c1fe8a8a4d08c9147e`.

## What to keep
The separate utility and destination rows; Holo Studio beside Gallery; the Studio immediately after the welcome; real supplied card renders instead of invented art; the twelve-sign order; the birth-chart/art distinction; the HTML cover-title direction; unchanged approved artwork and the existing homepage puzzle implementation.

## Review path and health
1. Header — improved, overflow discovery still needs work.
2. Home — clearer order, Studio is still absent from the phone's first viewport.
3. Holo showcase — strong artwork-led direction, credit and copy need tightening.
4. Find your sign — coherent visual selector, outcome and routing need verification.
5. Cover template — right architecture, not yet a compliant seven-cover asset set.
6. Brand documentation — useful v4 proposal, several internal contradictions need correction.

## Priority meaning
**MUST**: correct before calling the relevant deliverable complete. **SHOULD**: recommended refinement. **COULD**: optional experiment. Recommendations are proposed values, not measurements of CSS that was not supplied.

## NAV-01 — Make overflow destinations discoverable [MUST]

**What I see.** The desktop after-image separates utilities from grouped destinations. This is easier to scan than the old compressed row. At 1024px the next destination is visibly cut off; at 768px Holo Studio is near the clipped edge. The Menu button remains available.

**Why it matters.** A fade can hint at overflow, but it does not tell a first-time visitor where the remaining destinations are. Hiding the Studio at the edge works against the stated promotion goal.

**Concrete change.** Keep Saira at 13px/700, with 12px horizontal link padding and a minimum 44px clickable height. When the row overflows, show a 44 x 44px forward/back control or a clearly labelled More menu; retain the full Menu as an alternative. Keep Holo Studio adjacent to Gallery and bring the active link into view. Do not make the words smaller.

**Evidence.** E01; E02; source Brand Kit v4, page 7.

**Verification.** At 768, 1024 and the actual header breakpoints, reach every destination by pointer and keyboard. Confirm that controls reveal the hidden items and do not obscure focus. Interaction is not verified by these screenshots.

## NAV-02 — Make wallet connection a utility, not the dominant invitation [SHOULD]

**What I see.** Connect is a filled phosphor-green utility button while the Home primary action is also green. The burn strip sits above both rows. On the 390px image, Holo Studio is not visible in the first viewport.

**Why it matters.** The hierarchy invites an optional wallet connection before the visitor has discovered the free creative experience. The message and the visual emphasis are pulling in different directions.

**Concrete change.** Use a ghost treatment for disconnected Connect: #070707 fill, #F1EFE6 text, #3D3D3D border, 46px height. Keep green for the local primary action. Retain fire/ember for Burn and gold for the prize timer. Do not remove existing wallet actions or alter transaction behavior. Consider a non-sticky burn strip in the isolated preview, rather than letting it consume permanent vertical space.

**Evidence.** E01; E02; E05; source Brand Kit v4, page 7.

**Verification.** Check mobile first-screen content and scrolled sticky states with a disconnected wallet. Any change to the existing burn-strip behavior remains a design proposal.

## HOME-01 — Keep the new order, but give mobile visitors a Studio entry sooner [SHOULD]

**What I see.** The after-layout places the Studio immediately after the welcome, followed by the experience directory and game announcements; the large Bonfire section moves below the arcade. On the full phone comparison, the existing hero card precedes the Studio, while the 390px first viewport still offers Play free and Make your Starprint.

**Why it matters.** Moving the Studio up is the right direction. However, section order alone does not make it discoverable from the phone's first screen. It remains below a substantial hero.

**Concrete change.** Keep the Studio directly after the hero. Propose replacing the hero's secondary Make your Starprint button with Try Holo Studio, using a 46px ghost button. Keep Play free green. Preserve Make your Starprint as an accessible text link and in its existing navigation destination. Avoid adding a third full-width hero button. This priority change needs Markus's approval.

**Evidence.** E03; E04; E05.

**Verification.** At 390 x 844, a visitor can see a Studio entry without scrolling, with no horizontal overflow. Retain the existing homepage puzzle implementation; do not substitute the excluded uploaded puzzle file.

## HOME-02 — Reduce repeated destination promotion [COULD]

**What I see.** After a full Studio showcase and sign picker, Home presents another Holo Studio destination tile before the game announcements. The phone directory uses narrow two-column tiles with tall text blocks.

**Why it matters.** Repeated routes add length without adding much new information. A stronger Studio feature should not make the rest of the community feel buried.

**Concrete change.** After the showcase, use three compact routes: Play the arcade, Help test a game, and Explore the Gallery. Keep Community in its later section and Starprints in the clarification link and navigation. At 390px, test single-column compact rows with 16px padding, 20px Saira titles and 14px descriptions capped at two short lines. Keep all destinations available elsewhere.

**Evidence.** E03; E04.

**Verification.** Compare scroll distance and comprehension on the same phone viewport. This is a proposed simplification, not a finding that the current links are broken.

## HOLO-01 — Keep the real cards and make authorship readable outside them [SHOULD]

**What I see.** The showcase uses three supplied rendered cards, a clear Enter the Holo Studio action and an outlined Gallery action. The small caption names the works, but artist attribution primarily lives inside the small card images.

**Why it matters.** The approved artwork is the strongest brand signal here. Its credit should remain legible even when the decorative card stack is small on a phone.

**Concrete change.** Keep the three original card PNGs unchanged. Add a 14px Saira caption in #A3A199: Artwork by BEX and COZMC. Use a 32-40px desktop / 28-32px mobile Saira 800 heading at 1.05 line height. Keep the primary button phosphor green and at least 46px tall. Keep the main card unoccluded; confine supporting-card overlap to the surrounding stack, not the featured face or title.

**Evidence.** E03; E04; E07; supplied 5-holo-studio-cards; source Brand Kit v4, pages 8-9.

**Verification.** Confirm image alt-text behavior, card credits and no double announcement by screen readers. Those DOM properties cannot be assessed from the supplied captures.

## HOLO-02 — Preserve a free, local preview without implying ownership [MUST]

**What I see.** The showcase already says it is free, requires no wallet and keeps looks in this browser. Brand Kit page 10 nevertheless says that nothing is kept there, which conflicts with its own saved-look language. Page 8 also recommends gold for generic small highlights, although page 7 reserves gold for rewards.

**Why it matters.** Clear expectations are more useful than new effects. Visitors should not mistake a look for a mint, a purchase or an entitlement; the design rules should not contradict the interface.

**Concrete change.** Use this helper copy: Free to try. No wallet needed. Your look settings stay in this browser. Trying a look does not mint or transfer an NFT or give you ownership of the artwork. Keep the primary reassurance at 14px and the detail at 14px/1.5. Use #B06BFF or #59E6FF for neutral Studio accents, not reward gold. Keep #B79BFF only as an existing foil-gradient stop, not a new base violet token.

**Evidence.** E03 showcase crop; E07; source Brand Kit v4, pages 7, 8 and 10.

**Verification.** Test storage available/unavailable, reload, reset and recovery in the exact branch. The claim about local persistence comes from supplied copy, not a runtime test by this reviewer.

## HOLO-03 — Do not add another animation to sell the animation [MUST]

**What I see.** The reference showcase can be represented with the three supplied still renders. Static screenshots do not show whether loops, live renderers or page-level pause controls run correctly.

**Why it matters.** A visual review cannot certify performance or motion behavior. The existing puzzle, starfield, player card and Studio card would otherwise compete for both attention and resources.

**Concrete change.** Use the supplied still images on Home and Gallery; do not mount the Studio renderer there. Load below-the-fold media lazily and set intrinsic sizes. Keep the existing site puzzle animation rather than the excluded upload. Honor reduced motion with still states; pause nonessential animation when the page is hidden. Any shine sweep should be a single nonessential cue rather than a perpetual loop.

**Evidence.** E03; E07; source Brand Kit v4, pages 5, 8 and 14; user exclusion of COZMC-Puzzle.gif.

**Verification.** Observe reduced motion, background tab behavior, CPU/memory and slow-network recovery in a real browser. No performance pass is claimed here.

## SIGN-01 — Explain the destination before the twelve choices [SHOULD]

**What I see.** The selector uses the twelve zodiac glyphs and names in order. The explanation that each opens BEX's art is below the choices; the birth-chart distinction is also in the small footer line.

**Why it matters.** People should know that they are choosing an artwork, not calculating a birth chart, before pressing a sign. Important context should not depend on reading a low-emphasis line afterward.

**Concrete change.** Keep Find your sign as the heading and add above the grid: Choose a Zodiac Reaper by BEX to try in Holo Studio. Below it use a separate link: Looking for a birth chart? Make a Starprint. Propose six columns on desktop/tablet and three on phones, with 8px gaps, a minimum 72px tile height, 24px glyphs and 14px Saira labels. No birthday form, wallet gate or new calculation.

**Evidence.** E03 showcase; E04; E07; source Brand Kit v4, page 10.

**Verification.** Check all twelve existing artwork deep links and confirm that each opens the matching artwork. The screenshots establish the order and labels, not correct routing.

## SIGN-02 — Use accessible links and a truthful state model [MUST]

**What I see.** The visual tiles appear as individual sign destinations. No focus, pressed, loading or error state is supplied.

**Why it matters.** A good visual grid can still hide a broken link or keyboard problem. Selecting an artwork should not silently overwrite a saved look or announce a purchase.

**Concrete change.** Implement each sign as a real link to its existing artwork ID, with an accessible name such as Open Leo artwork in Holo Studio. Keep DOM order Aries through Pisces. Use a 2px phosphor focus outline with 3px offset. If the interaction navigates immediately, do not give it tab/tabpanel semantics or invent a persistent selection. Keep BEX's collection and card names unchanged.

**Evidence.** E07; source Brand Kit v4, pages 9-10; SOURCE-REQUEST.md.

**Verification.** Keyboard traversal, Enter activation, focus after navigation, invalid artwork URL, renderer failure and recovery all need branch tests.

## COVER-01 — Enforce the actual no-lettering requirement [MUST]

**What I see.** The comparison proposes HTML titles over artwork, which is the right system. However, the Adrift example still has small COZMC/ADRIFT markings on the ship and suit. The current Billiards reference has an 8 on the ball. Those are incompatible with a literal no-lettering/no-numbers production check.

**Why it matters.** Removing the big title alone would not satisfy the requested seven clean covers. An example that says text-free while retaining lettering makes acceptance ambiguous.

**Concrete change.** Treat the supplied Adrift graphic as a layout example only, not a fully compliant clean asset. Check every completed cover for titles, logos, numerals and small equipment markings. Do not change Adrift itself without scope approval. Preserve current cover.webp files. Do not redraw protected Reaper/collection artwork; flag a cover for review or skip it if faithful editing cannot keep protected content intact.

**Evidence.** E06; E08; SOURCE-REQUEST.md section A; user instruction against redrawing protected art.

**Verification.** Inspect each completed output at 100% and in its actual card. A dimensions check alone cannot certify fidelity or absence of lettering. No clean covers were generated in this review round.

## COVER-02 — Remove reward gold from ordinary subtitles [MUST]

**What I see.** The template uses gold for The Word Rescue and specifies gold Saira subtitles. The brand's navigation/button page says gold means rewards and must not identify a plain link.

**Why it matters.** A chapter title is not a reward. Consistent color meaning is more valuable than a decorative gold line on every game.

**Concrete change.** Set ordinary subtitles in #A3A199, or #F1EFE6 where the background needs stronger contrast. Reserve #F2C45C for verified prize badges or reward information. Use Saira 800, 24-32px title size depending on the card; 13-14px/700 subtitles, +0.06em tracking. Use 16px padding on phone cards and 20px on larger cards. Start with a localized black scrim, reaching about 80-85% only at the title edge, and visually check it does not bury the action.

**Evidence.** E06; source Brand Kit v4, pages 7 and 12; user color-token rule.

**Verification.** Check contrast against the actual composited background at each breakpoint. Keep the source artwork itself unchanged by the HTML overlay.

## COVER-03 — Avoid two competing visible titles [SHOULD]

**What I see.** The comparison criticizes repeating the title, but its Adrift template still shows ADRIFT in the artwork overlay and as a heading directly below it.

**Why it matters.** It solves inconsistent letterforms but retains the duplicated visual hierarchy. On small cards the repeated title takes room away from the description and action.

**Concrete change.** Make the HTML overlay the single visible game heading. Keep the tagline and actions beneath it; retain a semantic heading and a sensible accessible link name. On exceptionally small cards, move the one title below the image instead of showing both. Do not remove the canvas fallback or the only accessible game name.

**Evidence.** E06.

**Verification.** Test long titles at 320/390px and ensure there are no nested interactive elements. The fallback must retain a readable title if the cover image cannot load.

## COVER-04 — Resolve source-size and filename discrepancies before integration [MUST]

**What I see.** The README says all source covers are 1280 x 960, but the supplied Reaper Relics JPG is 1024 x 768. Brand Kit page 12 names a cover-640.webp copy, while the request derives cover-clean-640.webp from cover-clean.webp.

**Why it matters.** A silent upscale can lower image quality, and the wrong derivative filename can fail integration even when the main image looks correct.

**Concrete change.** Use the REQUEST integration paths: public/assets/<game>/cover-clean.webp and cover-clean-640.webp. Main image: 1280 x 960 RGB WebP, no transparency, no more than 250,000 bytes; derivative: 640 x 480. Check the branch's actual loader/tests before committing. For Reaper Relics, request an authorized larger source or use a carefully reviewed text-removal workflow; do not pretend upscaling supplies missing detail.

**Evidence.** SOURCE-REQUEST.md section A; source Brand Kit v4, page 12; measured source inventory in 03-artwork.

**Verification.** Validate all seven files, derivatives, naming, dimensions and bytes. Preserve originals and their hashes; a content review is still required.

## KIT-01 — Resolve copy contradictions, not by guessing current product status [MUST]

**What I see.** Page 2 says Cozmlings are hidden but its short description starts with them. The Gallery screenshot calls Guardians planned, while page 11 describes them as recognition sent by hand. Page 1 says the kit is compiled from the live site although v4 is labelled a proposal and the package separates live and branch screenshots.

**Why it matters.** A brand guide must distinguish an approved identity, a proposed presentation and verified live functionality. Editing the words is safe; inventing product status is not.

**Concrete change.** Use the proposed public description: Free games, community art and creative tools. A community on Algorand. Keep the Cozmling status note in the inventory, not the public pitch. Ask the implementation owner to verify the existing Guardian status and use the same approved wording throughout. Add source branch, commit SHA, capture date/time zone and approval status to the kit.

**Evidence.** Source Brand Kit v4, pages 1, 2 and 11; E07; SOURCE-REQUEST.md.

**Verification.** The new ZIP must identify the exact reviewed commit. No chain, wallet, ownership or deployment status was independently verified in this round.

## KIT-02 — Scope accessibility claims to actual evidence [MUST]

**What I see.** Page 14 lists accessibility rules under WCAG 2.2 AA. The screenshots do not establish keyboard operation, DOM semantics, motion behavior or compliance. The dim token is described only for black, but the system also has elevated dark panels.

**Why it matters.** A design target is not a passed accessibility audit. Using the same muted text token on a lighter panel can change its contrast.

**Concrete change.** Describe the kit as targeting WCAG 2.2 AA, not certifying it. Keep 44 x 44px touch targets as COZMC's stricter design rule, not the universal AA minimum. Use Mist #A3A199 for small text on #151515 or over imagery. The computed Dim #7D7C76 contrast is 5.017:1 on black but 4.362:1 on #151515, below the 4.5:1 normal-text target. Do not extend a black-background pass to a starfield.

**Evidence.** Source Brand Kit v4, page 14; 05-verification/contrast-calculations.json; W3C SC 1.4.3, 2.5.5 and 2.5.8.

**Verification.** Run contrast checks on actual composited states and test keyboard, reflow and reduced motion. Those checks remain pending.

## Evidence limits

Only supplied images/documents and file-level properties were examined. Browser links, keyboard/focus behavior, screen-reader behavior, local storage, asset loading, reduced motion, performance, wallet operations and branch tests were not run. The source README explicitly explains the chain-data ellipses as a capture-machine network limitation; they are not logged as a design defect. The 3.7-second uploaded MP4 was identified by file metadata only, not used as visual audit evidence. No code, live settings, artwork or original document was changed.

## Standards references

- W3C, Contrast (Minimum): https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html
- W3C, Target Size (Enhanced): https://www.w3.org/WAI/WCAG22/Understanding/target-size-enhanced.html
- W3C, Target Size (Minimum): https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html

External references support only the accessibility criteria; the product observations come from the supplied package.

## One next step

Claude should reconcile these findings against the incoming ZIP and its exact commit, then return the five reviewed surfaces with evidence. Markus decides the proposed hero priority and any release. The seven new clean game covers remain a separate unfinished art deliverable; their file-level acceptance contract is included in this handoff.
