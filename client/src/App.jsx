import React, { useState } from "react";
import { getToken } from "./api.js";
import DeskHost from "./DeskHost.jsx";
import Login from "./Login.jsx";

export default function App() {
  const [signedIn, setSignedIn] = useState(Boolean(getToken()));
  return signedIn ? <DeskHost /> : <Login onDone={() => setSignedIn(true)} />;
}
