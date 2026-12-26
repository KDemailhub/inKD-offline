import * as React from "react";
import * as TabsPrimitive from "@radix-ui/react-tabs";

import { cn } from "@/lib/utils";

const Tabs = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.Root>
>((props, ref) => <TabsPrimitive.Root ref={ref} data-tabs="" {...props} />);
Tabs.displayName = TabsPrimitive.Root.displayName;

const TabsList = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.List>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.List>
>(({ className, children, ...props }, ref) => {
  const own = React.useRef<HTMLDivElement | null>(null);
  const mark = React.useRef<HTMLSpanElement>(null);
  const was = React.useRef(-1);
  // One highlight that travels to the chosen tab, instead of one per tab.
  React.useLayoutEffect(() => {
    const list = own.current;
    if (!list) return;
    const place = () => {
      const tab = list.querySelector<HTMLElement>('[role="tab"][data-state="active"]');
      const m = mark.current;
      if (!m) return;
      m.style.opacity = tab ? "1" : "0";
      if (!tab) return;
      // The content comes in from the side the highlight is travelling towards.
      const now = Array.from(list.querySelectorAll('[role="tab"]')).indexOf(tab);
      if (was.current >= 0 && was.current !== now) (list.closest('[data-tabs]') as HTMLElement | null)?.style.setProperty("--tab-from", now > was.current ? "18px" : "-18px");
      was.current = now;
      m.style.transform = `translate(${tab.offsetLeft}px, ${tab.offsetTop}px)`;
      m.style.width = `${tab.offsetWidth}px`;
      m.style.height = `${tab.offsetHeight}px`;
    };
    place();
    const watch = new MutationObserver(place);
    watch.observe(list, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["data-state"] });
    const size = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(place);
    size?.observe(list);
    return () => { watch.disconnect(); size?.disconnect(); };
  }, []);
  return (
    <TabsPrimitive.List
      ref={(el) => { own.current = el; if (typeof ref === "function") ref(el); else if (ref) ref.current = el; }}
      className={cn(
        "relative inline-flex h-10 items-center justify-center rounded-md bg-muted p-1 text-muted-foreground",
        className,
      )}
      {...props}
    >
      <span ref={mark} aria-hidden className="pointer-events-none absolute left-0 top-0 rounded-sm bg-background shadow-sm transition-[transform,width] duration-300 [transition-timing-function:cubic-bezier(0.3,1.25,0.5,1)] motion-reduce:transition-none" />
      {children}
    </TabsPrimitive.List>
  );
});
TabsList.displayName = TabsPrimitive.List.displayName;

const TabsTrigger = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.Trigger>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.Trigger>
>(({ className, ...props }, ref) => (
  <TabsPrimitive.Trigger
    ref={ref}
    className={cn(
      "relative z-[1] inline-flex items-center justify-center whitespace-nowrap rounded-sm px-3 py-1.5 text-sm font-medium ring-offset-background transition-colors data-[state=active]:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50",
      className,
    )}
    {...props}
  />
));
TabsTrigger.displayName = TabsPrimitive.Trigger.displayName;

const TabsContent = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.Content>
>(({ className, ...props }, ref) => (
  <TabsPrimitive.Content
    ref={ref}
    className={cn(
      "inkd-tab-content mt-2 ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
      className,
    )}
    {...props}
  />
));
TabsContent.displayName = TabsPrimitive.Content.displayName;

export { Tabs, TabsList, TabsTrigger, TabsContent };
