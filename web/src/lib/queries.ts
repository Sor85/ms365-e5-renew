import {
  MutationCache,
  QueryCache,
  QueryClient,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query"

import { ApiError, get, type Session } from "@/lib/api"

export function createQueryClient() {
  // 登录失效或账户状态变化时重新读取会话，由入口决定显示哪个页面
  const onError = (error: Error) => {
    if (
      error instanceof ApiError &&
      (error.status === 401 || error.status === 403)
    ) {
      client.invalidateQueries({ queryKey: ["session"] })
    }
  }
  let previousToken: string | undefined
  const client = new QueryClient({
    queryCache: new QueryCache({
      onError,
      onSuccess(data, query) {
        if (query.queryKey[0] !== "session") return
        const { token } = data as Session
        if (previousToken && previousToken !== token)
          client.removeQueries({
            predicate: (q) => q.queryKey[0] !== "session",
          })
        previousToken = token
      },
    }),
    mutationCache: new MutationCache({ onError }),
    defaultOptions: {
      queries: {
        retry: (count, error) =>
          count < 2 && error instanceof ApiError && error.status === 0,
      },
    },
  })
  return client
}

/** 查询键就是接口路径。 */
export const useApi = <T>(path: string, refetchInterval?: number) =>
  useQuery({ queryKey: [path], queryFn: () => get<T>(path), refetchInterval })

export const useSession = () => useApi<Session>("session")

/** 写操作成功后刷新全部数据，再执行 onDone。 */
export function useAction<T = void, R = unknown>(
  action: (input: T) => Promise<R>,
  onDone?: (result: R) => void
) {
  const client = useQueryClient()
  return useMutation<R, Error, T>({
    mutationFn: action,
    onSuccess: async (result) => {
      onDone?.(result)
      await client.invalidateQueries()
    },
  })
}

/** 登录身份变化后丢弃上一个身份的数据。 */
export function useIdentityAction<T = void>(
  action: (input: T) => Promise<unknown>
) {
  const client = useQueryClient()
  return useMutation<unknown, Error, T>({
    mutationFn: action,
    onSuccess: async () => {
      client.removeQueries({ predicate: (x) => x.queryKey[0] !== "session" })
      await client.invalidateQueries({ queryKey: ["session"] })
    },
  })
}

export const fieldErrors = (error: Error | null) =>
  error instanceof ApiError ? error.fields : {}

/** 没有对应输入框的错误，需要单独显示。 */
export const formError = (error: Error | null) =>
  error && Object.keys(fieldErrors(error)).length === 0 ? error.message : null
