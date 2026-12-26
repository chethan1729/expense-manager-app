import { act } from "react-dom/test-utils";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { ProfilePage } from "@/components/ProfilePage";
import type { ProfileData } from "@/hooks/useProfile";

describe("Profile claim flow editor", () => {
  it("opens and cancels a flow when no profile person is configured", async () => {
    const profile: ProfileData = { name: "", aliases: [], dependents: [], claimFlows: [] };
    const noop = vi.fn();
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(
        <ProfilePage
          profile={profile}
          updateProfile={noop}
          addDependent={noop}
          updateDependent={noop}
          deleteDependent={noop}
          addClaimFlow={noop}
          updateClaimFlow={noop}
          deleteClaimFlow={noop}
          loading={false}
          policies={[]}
        />,
      );
    });

    const buttons = () => Array.from(container.querySelectorAll("button"));
    const addFlowButton = buttons().find((button) => button.textContent?.includes("Add flow"));
    expect(addFlowButton).toBeTruthy();
    await act(async () => addFlowButton?.click());

    expect(container.textContent).toContain("New emergency flow");
    expect(container.textContent).toContain("Add your name or a dependent above before saving an emergency flow.");

    const cancelButton = buttons().find((button) => button.textContent?.includes("Cancel"));
    expect(cancelButton).toBeTruthy();
    await act(async () => cancelButton?.click());
    expect(container.textContent).not.toContain("New emergency flow");
    await act(async () => root.unmount());
    container.remove();
  });
});