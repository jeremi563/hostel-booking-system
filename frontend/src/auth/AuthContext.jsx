import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  getCurrentUser,
  loginAccount,
  logoutAccount,
  registerAccount,
} from "../api/authApi.js";
import { ApiError } from "../api/apiClient.js";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [session, setSession] = useState({ status: "loading", user: null });
  const operationVersion = useRef(0);

  const refresh = useCallback(async () => {
    const version = ++operationVersion.current;
    setSession({ status: "loading", user: null });
    try {
      const user = await getCurrentUser();
      if (operationVersion.current === version) {
        setSession({ status: "authenticated", user });
      }
      return user;
    } catch (error) {
      if (operationVersion.current !== version) return null;
      if (error instanceof ApiError && error.status === 401) {
        setSession({ status: "anonymous", user: null });
        return null;
      }
      setSession({ status: "error", user: null, error });
      return null;
    }
  }, []);

  useEffect(() => {
    let active = true;
    const version = ++operationVersion.current;
    getCurrentUser()
      .then((user) => {
        if (active && operationVersion.current === version) {
          setSession({ status: "authenticated", user });
        }
      })
      .catch((error) => {
        if (!active || operationVersion.current !== version) return;
        if (error instanceof ApiError && error.status === 401) {
          setSession({ status: "anonymous", user: null });
        } else {
          setSession({ status: "error", user: null, error });
        }
      });
    return () => {
      active = false;
      if (operationVersion.current === version) {
        operationVersion.current += 1;
      }
    };
  }, []);

  const signIn = useCallback(async (credentials) => {
    const version = ++operationVersion.current;
    try {
      const user = await loginAccount(credentials);
      if (operationVersion.current === version) {
        setSession({ status: "authenticated", user });
      }
      return user;
    } catch (error) {
      if (operationVersion.current === version) {
        setSession({ status: "anonymous", user: null });
      }
      throw error;
    }
  }, []);

  const register = useCallback(async (values) => {
    const version = ++operationVersion.current;
    try {
      const user = await registerAccount(values);
      if (operationVersion.current === version) {
        setSession({ status: "authenticated", user });
      }
      return user;
    } catch (error) {
      if (operationVersion.current === version) {
        setSession({ status: "anonymous", user: null });
      }
      throw error;
    }
  }, []);

  const signOut = useCallback(async () => {
    const version = ++operationVersion.current;
    try {
      await logoutAccount();
    } catch (error) {
      if (!(error instanceof ApiError && error.status === 401)) {
        throw error;
      }
    }
    if (operationVersion.current === version) {
      setSession({ status: "anonymous", user: null });
    }
  }, []);

  const value = useMemo(
    () => ({
      ...session,
      refresh,
      signIn,
      register,
      signOut,
    }),
    [session, refresh, signIn, register, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within AuthProvider.");
  }
  return context;
}
