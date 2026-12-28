package api

import (
	"database/sql"
	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"net/http"
	"net/mail"
	"strings"
	"time"
)

type account struct {
	ID              string `json:"id"`
	Owner           int64  `json:"ownerId"`
	Name            string `json:"userName"`
	Client          string `json:"clientId"`
	Delegated       bool   `json:"isLogin"`
	NeedsCredential bool   `json:"needsCredential"`
	Created         string `json:"createdAt"`
}

const accountSQL = `SELECT id,owner,username,client,delegated,created,length(credential)=0 FROM accounts`

func readAccount(row interface{ Scan(...any) error }) (account, error) {
	var a account
	e := row.Scan(&a.ID, &a.Owner, &a.Name, &a.Client, &a.Delegated, &a.Created, &a.NeedsCredential)
	return a, e
}
func (s *server) home(w http.ResponseWriter, r *http.Request) {
	u := current(r)
	list, e := s.list(u.ID)
	if e != nil {
		problem(w, e)
		return
	}
	cfg, e := s.settings()
	if e != nil {
		problem(w, e)
		return
	}
	if s.sender.Preview {
		cfg.Notice = "模拟环境：不连接 Microsoft Graph，仅使用虚构数据。\n" + cfg.Notice
	}
	reply(w, object{"accounts": list, "quota": u.Quota, "notice": cfg.Notice})
}
func (s *server) allAccounts(w http.ResponseWriter, r *http.Request) {
	list, e := s.list(0)
	if e != nil {
		problem(w, e)
		return
	}
	reply(w, list)
}
func (s *server) account(w http.ResponseWriter, r *http.Request) {
	u := current(r)
	a, e := readAccount(s.db.QueryRow(accountSQL+` WHERE id=? AND (owner=? OR ?)`, chi.URLParam(r, "id"), u.ID, u.Admin))
	if e == sql.ErrNoRows {
		fail(w, 404, "账号不存在")
		return
	}
	if e != nil {
		problem(w, e)
		return
	}
	reply(w, a)
}
func (s *server) remove(w http.ResponseWriter, r *http.Request) {
	u := current(r)
	res, e := s.db.Exec(`DELETE FROM accounts WHERE id=? AND (owner=? OR ?)`, chi.URLParam(r, "id"), u.ID, u.Admin)
	changed(w, res, e)
}
func (s *server) save(w http.ResponseWriter, r *http.Request) {
	var in struct {
		UserName, ClientID, Secret, Ticket string
		IsLogin                            bool
	}
	if !decoded(w, r, &in) {
		return
	}
	u := current(r)
	id := chi.URLParam(r, "id")
	fresh := r.Method == "POST"
	addr, e := mail.ParseAddress(in.UserName)
	if e != nil || addr.Address != in.UserName || len(in.UserName) > 64 || len(in.ClientID) != 36 || uuid.Validate(in.ClientID) != nil {
		fail(w, 400, "账号或客户端 ID 格式错误")
		return
	}
	if fresh {
		id = uuid.NewString()
	}
	var sealed []byte
	saved := false
	if in.IsLogin && in.Secret != "" {
		fail(w, 400, "委托模式不接受账号密码")
		return
	}
	if in.IsLogin && in.Ticket != "" {
		auth := s.authorized(r, in.Ticket, in.UserName, in.ClientID)
		if auth == nil {
			fail(w, 400, "微软授权已失效或与当前账号不匹配")
			return
		}
		defer func() { s.finishAuthorization(r, auth, saved) }()
		sealed = s.vault.Seal(nil, nil, auth.data, []byte("account:"+id))
	}
	if in.Secret != "" {
		if strings.TrimSpace(in.Secret) == "" {
			fail(w, 400, "凭据不能为空白")
			return
		}
		sealed = s.vault.Seal(nil, nil, []byte(in.Secret), []byte("account:"+id))
	}
	if fresh {
		if sealed == nil {
			fail(w, 400, "新账号需要凭据")
			return
		}
		res, e := s.db.Exec(`INSERT INTO accounts(id,owner,username,client,delegated,credential,created) SELECT ?,id,?,?,?,?,? FROM users WHERE id=? AND status=1 AND quota>(SELECT count(*) FROM accounts WHERE owner=users.id)`, id, in.UserName, in.ClientID, in.IsLogin, sealed, time.Now().UTC().Format(time.RFC3339Nano), u.ID)
		if e == nil {
			if n, _ := res.RowsAffected(); n == 0 {
				fail(w, 409, "配额已满")
				return
			}
		}
		saved = changed(w, res, e)
		return
	}
	if sealed == nil {
		var valid bool
		err := s.db.QueryRow(`SELECT length(credential)>0 AND delegated=? AND username=? AND client=? FROM accounts WHERE id=? AND (owner=? OR ?)`, in.IsLogin, in.UserName, in.ClientID, id, u.ID, u.Admin).Scan(&valid)
		if err == sql.ErrNoRows {
			fail(w, 404, "账号不存在")
			return
		}
		if err != nil {
			problem(w, err)
			return
		}
		if !valid {
			fail(w, 400, "需要更新客户端机密或重新授权")
			return
		}
	}
	res, e := s.db.Exec(`UPDATE accounts SET username=?,client=?,delegated=?,credential=coalesce(?,credential) WHERE id=? AND (owner=? OR ?) AND ((length(credential)>0 AND delegated=? AND username=? AND client=?) OR ? IS NOT NULL)`, in.UserName, in.ClientID, in.IsLogin, sealed, id, u.ID, u.Admin, in.IsLogin, in.UserName, in.ClientID, sealed)
	saved = changed(w, res, e)
}
