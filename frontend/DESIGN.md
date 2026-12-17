# CHOPFRAME design contract

## Direction

A mobile-first digital cookbook with editorial headings, printed-paper surfaces,
black outlines, and tactile controls. Tagline: “From footage to flavour.”
Prioritize functionality, usability, responsiveness, then visual polish.

The UI UX Pro Max design-system search returned an unsuitable Claymorphism
recommendation; it was rejected. A targeted `neubrutalism` style search confirmed
hard borders, flat colors, offset shadows, and bold typography. Its mobile UX
guidance supports generous touch targets and 8px gaps. The user's palette and
font choices take precedence over database defaults.

## Tokens

| Token    | Value   | Role                                   |
| -------- | ------- | -------------------------------------- |
| cream    | #FFF8E7 | Page background                        |
| ink      | #171717 | Text, borders, shadows                 |
| mustard  | #FFD43B | Primary actions and measurement review |
| tomato   | #FF5A36 | Error and editorial emphasis           |
| lime     | #AEF359 | Completion                             |
| lavender | #C4A7FF | Secondary editorial section            |
| sky      | #8ED8FF | Information                            |
| paper    | #FFFFFF | Content surfaces                       |

Use ink text on all accent backgrounds. Each section has one dominant accent.
Measured ink contrast ratios: cream 16.93, mustard 12.58, tomato 5.78,
lime 13.46, lavender 8.81, sky 11.45, paper 17.93. All exceed 4.5:1.
Do not assume white text on accents passes.

- Display: Archivo Black; fallback sans-serif.
- Interface: Space Grotesk; fallback sans-serif.
- Technical labels: IBM Plex Mono; fallback monospace.
- Body: 16px minimum, line-height 1.5; reading width approximately 65 characters.
- Hero size: fluid 40–96px; page title: 32–64px; section title: 24–40px.
- Spacing: 8, 16, 24, 32, 40, 48, 64, 80, 96px.
- Borders: 3px primary, 2px secondary, solid ink.
- Shadows: 3px mobile/small, 6px standard, 8px featured, solid ink, no blur.
- Radius: 0px editorial panels, 4px fields, 8px controls, maximum 12px.
- Content maximum: 1440px including gutters.
- Gutters: 16px mobile, 24px tablet, 40px desktop.
- Touch targets: at least 44×44 CSS pixels; primary mobile actions 48px tall.
- Focus: visible ink outline with paper separation from dark borders.
- Motion: 150ms controls, 300ms page reveals; reduced motion removes translation
  and entrance animation without removing state feedback.

Implement these as shared CSS custom properties during scaffolding.

## Routes and composition

### Landing

On phones, show the wordmark, compact menu, headline, copy, upload action, and
record action before the sample composition. Avoid autoplay. On desktop, use
an asymmetric headline and sample-video composition. The recipe card and arrow
explain the video-to-recipe relationship rather than filling empty space.

Use a numbered editorial sequence for “How it works,” not three identical cards.
The sample must contain a playable cooking video and matching recipe, clearly
identified as sample content. Do not invent media provenance.

### Upload

Keep upload and record choices visible. A file input provides a keyboard and
touch alternative to dropping files. The selected state shows video, wrapping
filename, size, duration, replace, remove, and Generate Recipe.

Recording controls stay beside the preview. Explain permissions before opening
the camera. Offer file upload when recording or its output format is unsupported.
Upload progress uses actual transferred bytes. Cancellation and retry are explicit.

### Processing

Use an outlined kitchen-order ticket. Display only backend-reported status,
stages, and progress. Unknown progress uses an indeterminate indicator.
Keep long-running jobs distinct from failures. Announce stage changes, not every
poll or progress tick.

### Recipe

Phones use one column: video, recipe header, ingredients, then instructions.
Keep the video non-sticky on small screens so it does not consume reading space.
Use explicit timestamp actions to return to the player; playback never scrolls
instructions automatically.

At 1024px and above, use approximately 45% video and 55% recipe, with a sticky
player only when viewport height accommodates it. Preserve readable line lengths.

Ingredients are a shopping checklist. Measurement editing expands inline with
quantity, unit, Save, Cancel, and Restore original. Mark local edits and uncertain
measurements with text, not color alone. Preserve original server values.

Instructions form an ordered list with step numbers, timestamps, visual cues,
and completion controls. Print output omits navigation, player, and edit controls.

## Interaction and state rules

- Buttons have hard shadows; press motion collapses the shadow without shifting layout.
- Enable hover effects only on devices that support hover.
- Keep primary mobile actions full width, within normal document flow.
- Mobile navigation uses an accessible disclosure; do not add a focus trap unless modal.
- Use dialogs only when a destructive action would lose meaningful user work.
- Label fields visibly. Place recoverable errors beside the relevant action.
- Use semantic controls, visible focus, and text status labels.
- Retain selected media through retry where browser memory permits.
- Never show simulated progress or silently substitute mock results.
- Loading, empty, selected, cancelled, failed, and completed states share the same
  outlined visual language. Skeletons reserve space and stop moving under reduced motion.
- Generated content renders as text. No arbitrary generated HTML.

## Responsive and accessibility verification

Test widths 320, 360, 375, 390, 412, 430, 600, 768, 820, 1024, 1280,
1366, 1440, 1536, 1920, 2560, and 3440px, plus intermediate widths.
Check portrait, landscape, 200% zoom, keyboard operation, reduced motion,
long filenames, long recipe names, missing fields, and safe-area insets.

Reserve space for shadows. Fix overflowing elements rather than masking the
document with overflow-x: hidden. Verify focus remains visible around sticky content.
Support captions when supplied and keep every action available without hover.

## Copy and visual audit

Use concrete instructions and recovery actions. Do not add fake testimonials,
statistics, social links, policies, badges, gradients, glass panels, or decorative
floating motion. Audit copy with no-ai-slop and visual decisions against the
user's explicit exclusions. Every visible control must work.

## Integration decisions

Use the user's provisional `/api/uploads/presign`, `/api/jobs`,
`/api/jobs/:jobId`, and `/api/jobs/:jobId/recipe` contract behind a typed adapter.
This intentionally differs from the root README's proposed endpoints.
Prefer the repository's planned Amplify hosting when preparing deployment.

Unresolved external inputs: backend URL, confirmed upload formats and limits,
signed upload headers, playback URL renewal, retry semantics, and licensed sample
cooking media. Mock mode must be explicit and distinguishable from real analysis.

## Verification status

Design research and palette contrast checks are complete. Browser, responsive,
screen-reader, and interaction checks require the implemented application.
