import * as React from "react"
import { Slot as SlotPrimitive } from "radix-ui"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"
import { LAYER_GHOST_DARK } from "@/config/theme"

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg text-sm font-medium transition-[color,box-shadow,transform] duration-150 ease-out disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 shrink-0 [&_svg]:shrink-0 outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-primary/90",
        destructive:
          "bg-destructive-fill text-white hover:bg-destructive-fill/90 focus-visible:ring-destructive/20 dark:focus-visible:ring-destructive/40",
        outline:
          "border bg-background hover:bg-accent hover:text-accent-foreground dark:shadow-xs dark:bg-input/30 dark:border-input dark:hover:bg-input/50",
        secondary:
          `bg-secondary text-secondary-foreground hover:bg-secondary/80 ${LAYER_GHOST_DARK}`,
        ghost:
          "hover:bg-accent hover:text-accent-foreground dark:hover:bg-accent/50",
        link: "text-primary underline-offset-4 hover:underline",
        rose: "dark:bg-rose-500 dark:hover:bg-rose-600 dark:data-[state=open]:bg-rose-600",
        // 확인·제출 등 주요 액션 표준 색 (= MAIN_PALETTE[0] / --brand)
        brand: "bg-brand text-white hover:bg-brand/90 dark:shadow-xs",
      },
      size: {
        default: "h-9 px-4 py-2 has-[>svg]:px-3",
        sm: "h-8 rounded-lg gap-1.5 px-3 has-[>svg]:px-2.5",
        lg: "h-10 rounded-lg px-6 has-[>svg]:px-4",
        icon: "size-9",
        "icon-sm": "size-8",
        "icon-lg": "size-10",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant,
  size,
  asChild = false,
  static: isStatic = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
    /** true면 누를 때 scale 피드백 비활성화 (link 변형은 항상 비활성) */
    static?: boolean
  }) {
  const Comp = asChild ? SlotPrimitive.Slot : "button"

  // 누름 피드백: link 변형·static 제외하고 active 시 0.96 축소
  const tapScale = !isStatic && variant !== "link" ? "active:not-disabled:scale-[0.96]" : ""

  return (
    <Comp
      data-slot="button"
      className={cn(buttonVariants({ variant, size }), tapScale, className)}
      {...props}
    />
  )
}

export { Button, buttonVariants }
