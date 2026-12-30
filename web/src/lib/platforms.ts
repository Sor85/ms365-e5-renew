import { IconBell, IconWebhook, type Icon } from "@tabler/icons-react"

import bark from "@/assets/platforms/bark.png"
import dingtalk from "@/assets/platforms/dingtalk.png"
import discord from "@/assets/platforms/discord.svg"
import feishu from "@/assets/platforms/feishu.png"
import gmail from "@/assets/platforms/gmail.svg"
import gotify from "@/assets/platforms/gotify.png"
import ntfy from "@/assets/platforms/ntfy.svg"
import onebot from "@/assets/platforms/onebot.png"
import pushdeer from "@/assets/platforms/pushdeer.png"
import pushover from "@/assets/platforms/pushover.svg"
import pushplus from "@/assets/platforms/pushplus.png"
import qq from "@/assets/platforms/qq.png"
import serverchan from "@/assets/platforms/serverchan.svg"
import slack from "@/assets/platforms/slack.svg"
import teams from "@/assets/platforms/teams.svg"
import telegram from "@/assets/platforms/telegram.svg"
import wecom from "@/assets/platforms/wecom.png"
import wxpusher from "@/assets/platforms/wxpusher.png"

type Logo = { src: string; className: string }

/**
 * 各标志的形状和留白不同，按同一尺寸显示时大小不一，
 * 因此按形状缩放，使其看起来大小一致。
 */
const SQUARE = "scale-84 rounded-[24%]"
const ROUND = "scale-92"

const LOGOS: Record<string, Logo> = {
  email: { src: gmail, className: "scale-96" },
  telegram: { src: telegram, className: ROUND },
  qq: { src: qq, className: "scale-100" },
  onebot: { src: onebot, className: "scale-92 dark:invert" },
  wecom: { src: wecom, className: "scale-102" },
  wecomapp: { src: wecom, className: "scale-102" },
  dingtalk: { src: dingtalk, className: ROUND },
  feishu: { src: feishu, className: "scale-102" },
  serverchan: { src: serverchan, className: SQUARE },
  pushplus: { src: pushplus, className: SQUARE },
  wxpusher: { src: wxpusher, className: SQUARE },
  bark: { src: bark, className: SQUARE },
  pushdeer: { src: pushdeer, className: "scale-102 dark:brightness-175" },
  discord: { src: discord, className: "scale-100" },
  slack: { src: slack, className: "scale-90" },
  teams: { src: teams, className: "scale-98" },
  ntfy: { src: ntfy, className: "scale-92" },
  gotify: { src: gotify, className: "scale-110" },
  pushover: { src: pushover, className: ROUND },
}

export const platformLogo = (type: string): Logo | undefined => LOGOS[type]

/** 没有品牌标志的平台使用通用图标。 */
export const platformIcon = (type: string): [Icon, string] =>
  type === "webhook" ? [IconWebhook, "#d0427a"] : [IconBell, "#64748b"]
