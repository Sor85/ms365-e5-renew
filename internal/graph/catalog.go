package graph

import (
	"crypto/rand"
	"net/url"
	"slices"
	"strings"
)

const root = "https://graph.microsoft.com/beta"

// upload 是唯一写入数据的接口，每次在 OneDrive 中创建一个随机文本文件。
const upload = "/me/drive/root:/程序自动创建的文件夹/{random}/{random}.txt:/content"

// api 是一个可调用的接口，app 表示应用身份也能调用。
type api struct {
	name, permission string
	app              bool
	path             string
}

var catalog = []api{
	{"用户.用户.列出用户", "User.Read.All", true, "/users"},
	{"用户.见解.共享的列表", "Sites.Read.All", true, "/me/insights/shared"},
	{"用户.见解.列出趋势", "Sites.Read.All", true, "/me/insights/trending"},
	{"用户.见解.使用的列表", "Sites.Read.All", true, "/me/insights/used"},
	{"用户.组织层次架构.列出直接下属", "User.Read.All", true, "/me/directReports"},
	{"用户.预览版的首选(和区域).获取", "User.Read.All", false, "/me/settings/regionalAndLanguageSettings"},
	{"用户.用户设置.获取设置", "User.Read.All", true, "/me/settings/"},
	{"组.组.列出组", "Directory.Read.All", true, "/groups"},
	{"组.组.列出隶属于", "Directory.Read.All", true, "/me/memberOf"},
	{"日历.日历.列出日历", "Calendars.Read", true, "/me/calendars"},
	{"日历.日历.列出事件", "Calendars.Read", true, "/me/calendar/events"},
	{"日历.日历组.列出日历组", "Calendars.Read", true, "/me/calendarGroups"},
	{"云通信.状态(预览版).获取状态", "Presence.Read.All", false, "/me/presence"},
	{"客户预订(预览版).预订货币.列表", "BookingsAppointment.ReadWrite.All", true, "/bookingCurrencies"},
	{"文件.驱动器.列出可用的驱动器", "Files.Read.All", true, "/me/drives"},
	{"文件.驱动器.列出子项", "Files.Read.All", true, "/me/drive/root/children"},
	{"文件.驱动器.共享文件", "Files.Read.All", true, "/me/drive/sharedWithMe"},
	{"文件.驱动器.列出关注的项", "Files.Read.All", false, "/me/drive/following"},
	{"文件.驱动器项目.上载", "Files.ReadWrite.All", true, upload},
	{"邮件.邮件.列出邮件", "Mail.Read", true, "/me/messages"},
	{"邮件.邮件文件夹.列出邮件文件夹", "Mail.Read", true, "/me/mailFolders"},
	{"邮件.规则.列出规则", "MailboxSettings.Read", true, "/me/mailFolders/inbox/messageRules"},
	{"邮件.类别.列出类别", "Mail.Read", true, "/me/inferenceClassification/overrides"},
	{"人员和工作场所智能.人员.列出人员", "People.Read.All", false, "/me/people"},
	{"人员和工作场所智能.见解.列出趋势", "Sites.Read.All", true, "/me/insights/trending"},
	{"人员和工作场所智能.见解.使用的列表", "Sites.Read.All", true, "/me/insights/used"},
	{"人员和工作场所智能.见解.共享的列表", "Sites.Read.All", true, "/me/insights/shared"},
	{"个人联系人.联系人.列出联系人", "Contacts.Read", true, "/me/contacts"},
	{"个人联系人.联系人文件夹.列出联系人文件夹", "Contacts.Read", true, "/me/contactFolders"},
	{"个人联系人.类别.列出类别", "MailboxSettings.Read", true, "/me/outlook/masterCategories"},
	{"网站和列表.网站.关注网站列表", "Sites.Read.All", true, "/me/followedSites"},
	{"任务和计划.计划.列出用户的计划", "Group.Read.All", false, "/me/planner"},
	{"任务和计划.计划.列出用户收藏的计划", "Group.Read.All", false, "/me/planner/favoritePlans"},
	{"任务和计划.计划.列出用户最近使用的计划", "Group.Read.All", false, "/me/planner/recentPlans"},
	{"任务和计划.任务.列出用户的任务", "Group.Read.All", false, "/me/planner/tasks"},
	{"团队合作.团队.列出你的团队", "Directory.Read.All", false, "/me/joinedTeams"},
	{"预览版上(办事).任务列表.列出任务列表", "Tasks.ReadWrite", false, "/me/todo/lists"},
}

// available 返回指定调用方式可用的接口。
func available(delegated bool) []api {
	return slices.DeleteFunc(slices.Clone(catalog), func(a api) bool { return !delegated && !a.app })
}

// Permissions 返回指定调用方式需要授予的 Graph 权限。
func Permissions(delegated bool) []string {
	var list []string
	for _, a := range available(delegated) {
		list = append(list, a.permission)
	}
	slices.Sort(list)
	return slices.Compact(list)
}

// url 生成请求地址，应用身份没有 /me，改为指定用户。
func (a api) url(account Account) string {
	path := a.path
	if !account.Delegated {
		path = strings.Replace(path, "/me/", "/users/"+url.PathEscape(account.User)+"/", 1)
	}
	for strings.Contains(path, "{random}") {
		path = strings.Replace(path, "{random}", rand.Text(), 1)
	}
	return root + path
}
