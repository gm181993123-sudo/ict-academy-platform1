INSERT INTO settings (key, value) VALUES ('paymentWalletNumber', '01XXXXXXXXX')
ON CONFLICT(key) DO UPDATE SET value = excluded.value;
--> statement-breakpoint
INSERT INTO settings (key, value) VALUES ('paymentWalletLabel', 'فودافون كاش')
ON CONFLICT(key) DO UPDATE SET value = excluded.value;
