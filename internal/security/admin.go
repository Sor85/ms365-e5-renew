package security

import (
	"crypto/rand"
	"crypto/subtle"
	"database/sql"
	"errors"
	"strings"
	"time"
	"unicode/utf8"
)

// The environment override never creates an alternate login path.
func SetAdmin(db *sql.DB, password string) error {
	if password == "" {
		return nil
	}
	if len(password) > 1024 || utf8.RuneCountInString(strings.TrimSpace(password)) < 8 {
		return errors.New("ADMIN_PASSWORD 长度不符合要求")
	}
	tx, e := db.Begin()
	if e != nil {
		return e
	}
	defer tx.Rollback()
	var salt, digest []byte
	e = tx.QueryRow(`SELECT salt,digest FROM users WHERE admin=1`).Scan(&salt, &digest)
	if e != nil && e != sql.ErrNoRows {
		return e
	}
	if e == nil && subtle.ConstantTimeCompare(Digest(password, salt), digest) == 1 {
		return nil
	}
	salt = make([]byte, 16)
	rand.Read(salt)
	digest = Digest(password, salt)
	if e == sql.ErrNoRows {
		_, e = tx.Exec(`INSERT INTO users(id,name,admin,quota,created,salt,digest) VALUES(1,'admin',1,999,?,?,?)`, time.Now().UTC().Format(time.RFC3339Nano), salt, digest)
	} else {
		_, e = tx.Exec(`UPDATE users SET salt=?,digest=? WHERE admin=1`, salt, digest)
	}
	if e != nil {
		return e
	}
	if _, e = tx.Exec(`DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE admin=1)`); e != nil {
		return e
	}
	return tx.Commit()
}
