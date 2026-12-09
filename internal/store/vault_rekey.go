package store

// RekeyAll atomically re-encrypts all vault-protected columns across credentials,
// providers, websites, and vps, then updates vault_meta in one SQLite transaction.
func (db *DB) RekeyAll(reencrypt func(ct []byte) ([]byte, error), meta *VaultMeta) error {
	tx, err := db.Begin()
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()

	type blobRow struct {
		id int64
		ct []byte
	}
	rekeyTable := func(selectSQL, updateSQL string) error {
		rows, err := tx.Query(selectSQL)
		if err != nil {
			return err
		}
		var list []blobRow
		for rows.Next() {
			var r blobRow
			if err := rows.Scan(&r.id, &r.ct); err != nil {
				_ = rows.Close()
				return err
			}
			if len(r.ct) > 0 {
				list = append(list, r)
			}
		}
		if err := rows.Err(); err != nil {
			_ = rows.Close()
			return err
		}
		_ = rows.Close()
		for _, r := range list {
			nct, err := reencrypt(r.ct)
			if err != nil {
				return err
			}
			if _, err := tx.Exec(updateSQL, nct, r.id); err != nil {
				return err
			}
		}
		return nil
	}

	if err := rekeyTable(
		`SELECT id, ciphertext FROM credentials WHERE ciphertext IS NOT NULL`,
		`UPDATE credentials SET ciphertext=?, updated_at=CURRENT_TIMESTAMP WHERE id=?`,
	); err != nil {
		return err
	}
	if err := rekeyTable(
		`SELECT id, private_notes_enc FROM providers WHERE private_notes_enc IS NOT NULL`,
		`UPDATE providers SET private_notes_enc=?, updated_at=CURRENT_TIMESTAMP WHERE id=?`,
	); err != nil {
		return err
	}
	if err := rekeyTable(
		`SELECT id, panel_password_enc FROM websites WHERE panel_password_enc IS NOT NULL`,
		`UPDATE websites SET panel_password_enc=?, updated_at=CURRENT_TIMESTAMP WHERE id=?`,
	); err != nil {
		return err
	}
	if err := rekeyTable(
		`SELECT id, panel_password_enc FROM vps WHERE panel_password_enc IS NOT NULL`,
		`UPDATE vps SET panel_password_enc=?, updated_at=CURRENT_TIMESTAMP WHERE id=?`,
	); err != nil {
		return err
	}

	if _, err := tx.Exec(`INSERT INTO vault_meta(id, salt, verifier, recovery_key_hash, recovery_salt, recovery_wrapped_kek)
		VALUES(1,?,?,?,?,?)
		ON CONFLICT(id) DO UPDATE SET salt=excluded.salt, verifier=excluded.verifier,
		recovery_key_hash=excluded.recovery_key_hash, recovery_salt=excluded.recovery_salt,
		recovery_wrapped_kek=excluded.recovery_wrapped_kek, updated_at=CURRENT_TIMESTAMP`,
		meta.Salt, meta.Verifier, meta.RecoveryHash, meta.RecoverySalt, meta.RecoveryWrappedKEK); err != nil {
		return err
	}
	return tx.Commit()
}
