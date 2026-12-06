import { Routes, Route } from "react-router-dom";
import Workbench from "@/pages/Workbench";

// One <Route> per page in src/pages; BrowserRouter already wraps this in main.tsx.
export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Workbench />} />
      <Route path="*" element={<Workbench />} />
    </Routes>
  );
}
