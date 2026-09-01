// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { PhoneInput } from "@/components/builder/phone-input";

describe("PhoneInput", () => {
  it("shows the local number with the country's dial code stripped off", () => {
    render(<PhoneInput phone="+40 712345678" phoneCountry="RO" onChange={vi.fn()} />);
    expect(screen.getByPlaceholderText("712 345 678")).toHaveValue("712345678");
  });

  it("shows the full phone value when no country is selected yet", () => {
    render(<PhoneInput phone="555-1234" phoneCountry="" onChange={vi.fn()} />);
    expect(screen.getByPlaceholderText("712 345 678")).toHaveValue("555-1234");
  });

  it("shows the country's flag and dial code on the trigger", () => {
    render(<PhoneInput phone="+40 712345678" phoneCountry="RO" onChange={vi.fn()} />);
    expect(screen.getByRole("combobox", { name: "Phone country code" })).toHaveTextContent("+40");
  });

  it("composes the dial code and typed digits into one phone string on edit", async () => {
    const onChange = vi.fn();
    render(<PhoneInput phone="+40 " phoneCountry="RO" onChange={onChange} />);
    await userEvent.type(screen.getByPlaceholderText("712 345 678"), "7");
    expect(onChange).toHaveBeenCalledWith({ phone: "+40 7", phoneCountry: "RO" });
  });

  it("selecting a country composes its dial code with the existing local number", async () => {
    const onChange = vi.fn();
    render(<PhoneInput phone="712345678" phoneCountry="" onChange={onChange} />);
    await userEvent.click(screen.getByRole("combobox", { name: "Phone country code" }));
    await userEvent.click(await screen.findByRole("option", { name: /Romania/ }));
    expect(onChange).toHaveBeenCalledWith({ phone: "+40 712345678", phoneCountry: "RO" });
  });

  it("marks the number input invalid when passed invalid", () => {
    render(<PhoneInput phone="" phoneCountry="" onChange={vi.fn()} invalid />);
    expect(screen.getByPlaceholderText("712 345 678")).toHaveAttribute("aria-invalid", "true");
  });
});
