import { configureStore } from "@reduxjs/toolkit";
import { useDispatch, useSelector, type TypedUseSelectorHook } from "react-redux";
import { api } from "../lib/api";
import { supabase } from "../lib/supabase";
import auth, { initAuth, recoveryStarted, refreshSession, signedOut } from "./authSlice";
import ui from "./uiSlice";

export const store = configureStore({
  reducer: { auth, ui, [api.reducerPath]: api.reducer },
  middleware: (gdm) => gdm().concat(api.middleware),
});

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;
export const useAppDispatch: () => AppDispatch = useDispatch;
export const useAppSelector: TypedUseSelectorHook<RootState> = useSelector;

/** Wires Supabase's auth events into Redux. Call once at start-up. */
export function startAuth(): void {
  if (!supabase) return;
  void store.dispatch(initAuth());
  supabase.auth.onAuthStateChange((event, session) => {
    // Never call other Supabase methods synchronously in here (it can deadlock) — defer.
    setTimeout(() => {
      if (event === "PASSWORD_RECOVERY") store.dispatch(recoveryStarted());
      if (event === "SIGNED_OUT") {
        store.dispatch(signedOut());
        store.dispatch(api.util.resetApiState());
      } else if (event !== "INITIAL_SESSION") {
        void store.dispatch(refreshSession(session));
      }
    }, 0);
  });
}
