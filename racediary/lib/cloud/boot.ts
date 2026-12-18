'use client';
import { startCloud } from './sync';

/** Starts cloud sign-in and sync when the site has a cloud project. Without one the diary stays on this device. */
export function bootCloud() {
  void startCloud();
}
