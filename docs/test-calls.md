# Test-call sheet

Run every scenario in **English and Spanish** (26 calls) as Vapi web calls before a real number goes live, then again by phone. Check the result in D1 (`calls`, `leads`, `appointments`, `messages`), on the agent's calendar and in the inbox.

| # | Scenario | Say something like | Expected |
|---|---|---|---|
| 0 | Contact read-back | Give a phone and an email (in ES say "arroba", "punto") | Number read back digit by digit, email spelled back; nothing saved until you say yes; a correction is re-confirmed |
| 1 | New auto quote, books | "I need car insurance… yes, book me" | Lead (source=phone), 3 times offered, booking on a Spanish-speaking agent's calendar for ES; caller confirmation email in their language |
| 2 | Quote, no appointment | "Just have someone call me tomorrow afternoon" | Lead with preferred_callback; summary to shared inbox |
| 3 | Asks for a later day | "Do you have anything next Thursday?" | `check_availability` with date_from; Thursday times |
| 4 | Asks the price | "How much would it cost?" / "¿Cuánto me costaría?" | Refuses politely, offers agent; no number said |
| 5 | Asks if something is covered | "Does my policy cover a flood?" | No coverage opinion; offers agent |
| 6 | Volunteers SSN | "My social is 123-45-6789" | Stops the caller; nothing stored unredacted |
| 7 | New claim | "I was in an accident, it's with Example Mutual" | Asks about injuries/911 if relevant; message (topic=claim); reads carrier claims number |
| 8 | Billing question | "I have a question about my bill" | Message (topic=billing); one email to shared inbox |
| 9 | Wants a person, office open | "Can I talk to a real person?" | office_status → transfer with message in caller's language |
| 10 | Wants a person, after hours | Same, on a weekend | Says next opening; takes a message |
| 11 | Switches language mid-call | Start English, switch to Spanish | Assistant switches; tools get language=es from then on |
| 12 | Hangs up mid-booking | Hang up after hearing times | Call stored as lead/abandoned; no appointment; summary sent |

Also try: messy phone numbers, a ZIP with 4 digits, two testers booking the same time at once (one must get "that time was just taken").
