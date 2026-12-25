# Yapak Natin on Cloudflare Workers

The device scrapbook uses browser storage. Use **Backup** before changing domains or moving to a shared scrapbook. **Restore** on the destination imports the backup and queues imported records when paired.

## Shared scrapbook

1. Run [schema.sql](supabase/schema.sql) in the intended Supabase project. Existing installations also need the updated schema for atomic pairing and explicit grants.
2. Enable the preferred sign-in provider. For Google, register the Supabase callback in Google Cloud. In Supabase Auth, set Site URL and allowed redirects to the deployed HTTPS origin. For email sign-in outside the project team, configure custom SMTP.
3. Copy the two variables from [.env.example](.env.example) into an ignored .env.local file. Use the project URL and a publishable or legacy anon key. Vite embeds both values in the client build. Keep service-role and secret keys out of it.
4. Run npm ci, npm run build, then npx wrangler@4 deploy. The Worker serves dist. With neither variable set, the build supports device storage and backups only. Rebuild after any variable change.
5. Sign in on two devices. Create a scrapbook on one, then join with the invite code on the other. Check adding, editing and deleting a memory, changing the cover photo, reconnecting after an offline edit, and signing out.
