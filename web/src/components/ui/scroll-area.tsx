import * as React from "react"
import { cn } from "cn"
import { ScrollArea as ScrollAreaPrimitive } from "radix-ui"

/** 项目内唯一的滚动条实现，粗细、离边距离和两端留白只在这里定义。 */
function ScrollArea({
  className,
  children,
  orientation = "vertical",
  ...props
}: React.ComponentProps<typeof ScrollAreaPrimitive.Root> & {
  orientation?: "vertical" | "horizontal"
}) {
  return (
    <ScrollAreaPrimitive.Root
      data-slot="scroll-area"
      type="auto"
      className={cn("relative overflow-hidden", className)}
      {...props}
    >
      <ScrollAreaPrimitive.Viewport
        data-slot="scroll-area-viewport"
        className={cn(
          "size-full rounded-[inherit] outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset",
          // Radix 的内容层是 display:table，纵向滚动时会被长内容撑宽
          orientation === "vertical" && "[&>div]:block!"
        )}
      >
        {children}
      </ScrollAreaPrimitive.Viewport>
      <ScrollBar orientation={orientation} />
    </ScrollAreaPrimitive.Root>
  )
}

function ScrollBar({
  orientation,
}: {
  orientation: "vertical" | "horizontal"
}) {
  return (
    <ScrollAreaPrimitive.ScrollAreaScrollbar
      data-slot="scroll-area-scrollbar"
      data-orientation={orientation}
      orientation={orientation}
      className="group/scrollbar z-10 flex touch-none justify-end select-none data-horizontal:h-4 data-horizontal:flex-col data-horizontal:px-3.5 data-horizontal:pb-px data-vertical:w-4 data-vertical:py-3.5 data-vertical:pr-px"
    >
      <ScrollAreaPrimitive.ScrollAreaThumb
        data-slot="scroll-area-thumb"
        className="flex-none basis-[5px] rounded-full bg-scrollbar transition-[flex-basis] duration-150 group-hover/scrollbar:basis-[7px] group-active/scrollbar:basis-[7px]"
      />
    </ScrollAreaPrimitive.ScrollAreaScrollbar>
  )
}

export { ScrollArea }
