# Contributing to Slotly

Reproduce scheduling changes with sample data. Use local dates, explicit time zones and fictional attendees so other contributors can reproduce the same slot.

## Reproduce the change

Use Node.js 22.12 or later. The sample command starts a local development server.

```sh
npm ci
npm test
npm run build
npm run sample
```

## What to include in a pull request

Include the selected time zone, slot boundaries and expected booking state. For availability fixes, cover overlapping requests and adjacent slots. Keep real payment processing and hosted database changes out of routine testing.

Start from a new branch off `main`. Keep the change focused and include a regression case for any bug fix. Describe what you ran and which checks you skipped. Use synthetic examples and remove credentials, local paths and customer data from logs before sharing them.
