import type { Transition, Variants } from 'framer-motion';

export const MOTION_EASE = [0.22, 1, 0.36, 1] as const;

export const FAST_TRANSITION: Transition = {
  duration: 0.18,
  ease: MOTION_EASE,
};

export const BASE_TRANSITION: Transition = {
  duration: 0.26,
  ease: MOTION_EASE,
};

export const PAGE_TRANSITION: Transition = {
  duration: 0.24,
  ease: MOTION_EASE,
};

export const pageTransitionVariants: Variants = {
  initial: { opacity: 0, y: 8 },
  animate: {
    opacity: 1,
    y: 0,
    transition: PAGE_TRANSITION,
  },
  exit: {
    opacity: 0,
    y: -4,
    transition: { duration: 0.14, ease: MOTION_EASE },
  },
};

export const staggerContainerVariants: Variants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.045,
      delayChildren: 0.02,
    },
  },
};

export const staggerItemVariants: Variants = {
  hidden: { opacity: 0, y: 10 },
  visible: {
    opacity: 1,
    y: 0,
    transition: BASE_TRANSITION,
  },
};

export const dropdownVariants: Variants = {
  hidden: { opacity: 0, y: -6, scale: 0.97 },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: FAST_TRANSITION,
  },
  exit: {
    opacity: 0,
    y: -4,
    scale: 0.98,
    transition: { duration: 0.12, ease: MOTION_EASE },
  },
};

export const modalBackdropVariants: Variants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { duration: 0.18 } },
  exit: { opacity: 0, transition: { duration: 0.14 } },
};

export const modalContentVariants: Variants = {
  hidden: { opacity: 0, y: 10, scale: 0.97 },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: BASE_TRANSITION,
  },
  exit: {
    opacity: 0,
    y: 6,
    scale: 0.98,
    transition: { duration: 0.14, ease: MOTION_EASE },
  },
};

export const drawerVariants: Variants = {
  hidden: { x: '-100%' },
  visible: {
    x: 0,
    transition: { duration: 0.24, ease: MOTION_EASE },
  },
  exit: {
    x: '-100%',
    transition: { duration: 0.18, ease: MOTION_EASE },
  },
};

export const feedbackVariants: Variants = {
  hidden: { opacity: 0, y: -4, height: 0 },
  visible: {
    opacity: 1,
    y: 0,
    height: 'auto',
    transition: FAST_TRANSITION,
  },
  exit: {
    opacity: 0,
    y: -4,
    height: 0,
    transition: { duration: 0.12, ease: MOTION_EASE },
  },
};
