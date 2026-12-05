# Sign-in emails

Pasted into Supabase under Authentication > Emails. Sent from noreply@stormtyper.com through Resend (custom SMTP).

| Template | Subject | File |
|---|---|---|
| Magic link or OTP | Your Stormtyper code: {{ .Token }} | sign-in.html |
| Confirm sign up | Your Stormtyper code: {{ .Token }} | confirm-signup.html |

The code length (6) and life (10 minutes) are set under Authentication > Sign In / Providers > Email.
