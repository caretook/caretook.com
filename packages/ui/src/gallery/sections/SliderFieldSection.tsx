import { useState } from "react";
import { SliderField } from "../../index";
import { Example } from "../Example";

const SAYS = ["Never.", "Seldom.", "Now and then.", "Often.", "Always."];

export function SliderFieldSection() {
  const [value, setValue] = useState(2);
  return (
    <Example label="Steps in a row, the one it stands on in words">
      <div className="w-full">
        <h3 id="slider-example">How often</h3>
        <SliderField
          labelledBy="slider-example"
          steps={SAYS.length}
          value={value}
          onChange={setValue}
          says={SAYS[value]!}
          ends={["Never", "Always"]}
        />
      </div>
    </Example>
  );
}
