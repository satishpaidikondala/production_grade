const { expect } = require("chai");
const { ethers, upgrades } = require("hardhat");

describe("Upgrade V1 to V2", function () {
  let TokenVaultV1, TokenVaultV2, tokenVault, mockToken;
  let owner, user1;
  const depositFee = 500; // 5%

  beforeEach(async function () {
    [owner, user1] = await ethers.getSigners();

    const MockERC20 = await ethers.getContractFactory("MockERC20");
    mockToken = await MockERC20.deploy("Mock", "MCK");
    await mockToken.waitForDeployment();

    TokenVaultV1 = await ethers.getContractFactory("TokenVaultV1");
    TokenVaultV2 = await ethers.getContractFactory("TokenVaultV2");

    tokenVault = await upgrades.deployProxy(TokenVaultV1, [await mockToken.getAddress(), owner.address, depositFee], {
      initializer: "initialize",
      kind: "uups",
    });
    await tokenVault.waitForDeployment();

    // Setup V1 state
    await mockToken.mint(user1.address, ethers.parseEther("1000"));
    await mockToken.connect(user1).approve(await tokenVault.getAddress(), ethers.MaxUint256);
    await tokenVault.connect(user1).deposit(ethers.parseEther("100")); // Net 95
  });

  it("should preserve user balances after upgrade", async function () {
    const v1Balance = await tokenVault.balanceOf(user1.address);
    
    // Upgrade
    const tokenVaultV2 = await upgrades.upgradeProxy(await tokenVault.getAddress(), TokenVaultV2);
    await tokenVaultV2.waitForDeployment();
    
    expect(await tokenVaultV2.balanceOf(user1.address)).to.equal(v1Balance);
  });

  it("should preserve total deposits after upgrade", async function () {
    const v1Total = await tokenVault.totalDeposits();
    
    const tokenVaultV2 = await upgrades.upgradeProxy(await tokenVault.getAddress(), TokenVaultV2);
    
    expect(await tokenVaultV2.totalDeposits()).to.equal(v1Total);
  });

  it("should maintain admin access control after upgrade", async function () {
    const tokenVaultV2 = await upgrades.upgradeProxy(await tokenVault.getAddress(), TokenVaultV2);
    
    expect(await tokenVaultV2.hasRole(await tokenVaultV2.DEFAULT_ADMIN_ROLE(), owner.address)).to.be.true;
  });

  it("should allow setting yield rate in V2", async function () {
    const tokenVaultV2 = await upgrades.upgradeProxy(await tokenVault.getAddress(), TokenVaultV2);
    
    await tokenVaultV2.setYieldRate(1000); // 10%
    expect(await tokenVaultV2.getYieldRate()).to.equal(1000);
  });

  it("should calculate yield correctly", async function () {
    const tokenVaultV2 = await upgrades.upgradeProxy(await tokenVault.getAddress(), TokenVaultV2);
    
    // Set yield rate 10% (1000 bps)
    await tokenVaultV2.setYieldRate(1000);
    
    // Interact to checkpoint time
    await tokenVaultV2.connect(user1).claimYield(); // Initializes lastClaimTime
    
    // Advance time by 365 days
    const year = 365 * 24 * 60 * 60;
    await ethers.provider.send("evm_increaseTime", [year]);
    await ethers.provider.send("evm_mine");
    
    // Balance is 95. Yield should be 10% = 9.5
    const expectedYield = ethers.parseEther("9.5");
    
    // getUserYield calls internal calculation
    const currentYield = await tokenVaultV2.getUserYield(user1.address);
    // Be robust about small time differences? Exact check might strictly fail if off by second.
    // But Hardhat time manip is precise.
    expect(currentYield).to.be.closeTo(expectedYield, ethers.parseEther("0.001"));
  });

  it("should prevent non-admin from setting yield rate", async function () {
    const tokenVaultV2 = await upgrades.upgradeProxy(await tokenVault.getAddress(), TokenVaultV2);
    
    await expect(
      tokenVaultV2.connect(user1).setYieldRate(100)
    ).to.be.reverted; // AccessControl error
  });

  it("should allow pausing deposits in V2", async function () {
    const tokenVaultV2 = await upgrades.upgradeProxy(await tokenVault.getAddress(), TokenVaultV2);
    
    // Grant PAUSER_ROLE to owner (admin can grant)
    const PAUSER_ROLE = await tokenVaultV2.PAUSER_ROLE();
    await tokenVaultV2.grantRole(PAUSER_ROLE, owner.address);
    
    await tokenVaultV2.pauseDeposits();
    expect(await tokenVaultV2.isDepositsPaused()).to.be.true;
    
    await expect(
      tokenVaultV2.connect(user1).deposit(ethers.parseEther("10"))
    ).to.be.revertedWith("Deposits are paused");
  });
});
