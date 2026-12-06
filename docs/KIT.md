# Beds and kit

Beds and kit are bought for one dog and kept for life (DECISIONS #77). Values live in `src/data/kit.json` and the rules in `src/game/kit.ts`. Shop: My Kennel → a dog → **BED & KIT**.

**Comfort never buys speed.** Beds and kit help a dog recover, stay happy and bond with you. They never touch racing stats (a test checks this).

## Beds (one per dog; a new one replaces the old)

| Bed | Price | Overnight recovery | Mood / night | Condition / night |
|---|---|---|---|---|
| Straw Bed | free (every dog starts here) | ×1.00 | — | — |
| Fleece Blanket | 120 gns | ×1.05 | +0.5 | — |
| Raised Cot | 320 gns | ×1.10 | +0.5 | +0.5 |
| Memory Foam Bed | 700 gns | ×1.15 | +1 | +1 |
| Pharaoh's Daybed | 1,600 gns | ×1.20 | +1.5 | +1 |

The bed's recovery multiplies with the rest barn and the vet (docs/FACILITIES.md).

## Kit (one per slot: coat, collar, toy)

| Item | Slot | Price | Effect |
|---|---|---|---|
| Squeaky Camel | toy | 40 gns | +1 mood a night |
| Leather Collar | collar | 90 gns | +0.25 bond a night |
| Jewelled Collar | collar | 900 gns | +0.5 bond and +0.5 mood a night |
| Warm-up Coat | coat | 180 gns | races add 15% less fatigue |
| Cooling Coat | coat | 220 gns | training adds 15% less fatigue |

Studs don't use kit. Rehomed dogs can't be kitted out (they have a home of their own now).
