import React from "react";
import { StatusBar } from "expo-status-bar";
import DriveScreen from "./src/screens/DriveScreen";

export default function App() {
  return (
    <>
      <StatusBar style="light" />
      <DriveScreen />
    </>
  );
}
