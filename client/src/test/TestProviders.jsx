import * as Tooltip from "@radix-ui/react-tooltip";
import { domAnimation, LazyMotion, MotionConfig } from "motion/react";
import { VirtuosoMockContext } from "react-virtuoso";

export const TestProviders = ({ children }) => (
  <LazyMotion features={domAnimation}>
    <MotionConfig reducedMotion="always">
      <Tooltip.Provider>
        <VirtuosoMockContext.Provider value={{ viewportHeight: 800, itemHeight: 80 }}>
          {children}
        </VirtuosoMockContext.Provider>
      </Tooltip.Provider>
    </MotionConfig>
  </LazyMotion>
);
