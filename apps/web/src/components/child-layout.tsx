import type { ChildHome } from "@quizzie/contract";
import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from "react";
import { ChildSidebar } from "@/components/child-sidebar";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import { rememberSidebarOpen, sidebarOpenByDefault } from "@/lib/sidebar-state";

const HomeContext = createContext<ChildHome | null>(null);
const QuizFocusContext = createContext<(focused: boolean) => void>(() => {});

export function useChildHome(): ChildHome {
  const home = useContext(HomeContext);
  if (!home) throw new Error("useChildHome must be used inside ChildLayout");
  return home;
}

export function useQuizFocus() {
  return useContext(QuizFocusContext);
}

export function ChildLayout({ home, children }: { home: ChildHome; children: ReactNode }) {
  const [usuallyOpen, setUsuallyOpen] = useState(sidebarOpenByDefault);
  const [focused, setFocused] = useState(false);
  const [openDuringQuiz, setOpenDuringQuiz] = useState(false);
  const focus = useCallback((next: boolean) => {
    setFocused(next);
    setOpenDuringQuiz(false);
  }, []);

  useEffect(() => {
    if (!focused) rememberSidebarOpen(usuallyOpen);
  }, [focused, usuallyOpen]);

  return (
    <HomeContext.Provider value={home}>
      <QuizFocusContext.Provider value={focus}>
        <TooltipProvider>
          <SidebarProvider
            open={focused ? openDuringQuiz : usuallyOpen}
            onOpenChange={focused ? setOpenDuringQuiz : setUsuallyOpen}
          >
            <ChildSidebar home={home} />
            <SidebarInset>{children}</SidebarInset>
          </SidebarProvider>
        </TooltipProvider>
      </QuizFocusContext.Provider>
    </HomeContext.Provider>
  );
}
