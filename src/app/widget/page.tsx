import Navbar from "@/components/landing/navbar";
import WidgetEstimator from "@/components/widget/widget-estimator";

export default function WidgetPage() {
  return <>
    <Navbar />
    <main className="widget-page">
      <WidgetEstimator />
    </main>
  </>;
}
