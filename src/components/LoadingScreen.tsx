import React from 'react';
import { AnimatePresence, motion } from 'motion/react';

interface LoadingScreenProps {
  visible: boolean;
}

export const LoadingScreen: React.FC<LoadingScreenProps> = ({ visible }) => {
  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key="app-loading-screen"
          initial={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.42, ease: 'easeOut' } }}
          className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-th-bg text-th-fg select-none px-6 transition-colors duration-200"
        >
          {/* Centered Neue Machina Wordmark + Rounded Progress Track */}
          <div className="flex flex-col items-center">
            <h1 className="font-display text-[44px] sm:text-[58px] font-extrabold tracking-[-0.03em] leading-none text-th-fg whitespace-nowrap">
              W Board
            </h1>

            <div className="mt-6 w-56 sm:w-64 h-[7px] rounded-full bg-th-border overflow-hidden relative">
              <motion.div
                className="h-full rounded-full bg-th-fg"
                initial={{ width: '0%' }}
                animate={{ width: ['8%', '46%', '84%', '100%'] }}
                transition={{ duration: 1.9, times: [0, 0.35, 0.78, 1], ease: [0.22, 1, 0.36, 1] }}
              />
            </div>
          </div>

          {/* Bottom-center quiet attribution matching splash reference */}
          <div className="fixed bottom-10 inset-x-0 flex flex-col items-center text-center font-sans text-xs sm:text-[13px] font-normal leading-[1.45] tracking-[0.01em] text-th-muted">
            <span>Designed By Shariar</span>
            <span>Created By Aman</span>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
