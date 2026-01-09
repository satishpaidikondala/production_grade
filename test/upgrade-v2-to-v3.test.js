const { expect } = require("chai");
const { ethers, upgrades } = require("hardhat");

describe("Upgrade V2 to V3", function () {
  let TokenVaultV1, TokenVaultV2, TokenVaultV3, tokenVault, mockToken;
  let owner, user1;
  const depositFee = 500; // 5%

  beforeEach(async function () {
    [owner, user1] = await ethers.getSigners();
    const MockERC20 = await ethers.getContractFactory("MockERC20");
    mockToken = await MockERC20.deploy("Mock", "MCK");
    await mockToken.waitForDeployment();

    TokenVaultV1 = await ethers.getContractFactory("TokenVaultV1");
    TokenVaultV2 = await ethers.getContractFactory("TokenVaultV2");
    TokenVaultV3 = await ethers.getContractFactory("TokenVaultV3");

    tokenVault = await upgrades.deployProxy(TokenVaultV1, [await mockToken.getAddress(), owner.address, depositFee], {
      initializer: "initialize",
      kind: "uups",
    });
    
    // Setup V1 state
    await mockToken.mint(user1.address, ethers.parseEther("1000"));
    await mockToken.connect(user1).approve(await tokenVault.getAddress(), ethers.MaxUint256);
    await tokenVault.connect(user1).deposit(ethers.parseEther("100")); // Net 95

    // Upgrade to V2
    tokenVault = await upgrades.upgradeProxy(await tokenVault.getAddress(), TokenVaultV2);
    
    // Setup V2 state
    await tokenVault.setYieldRate(1000); // 10%
    const PAUSER_ROLE = await tokenVault.PAUSER_ROLE();
    await tokenVault.grantRole(PAUSER_ROLE, owner.address);
  });

  it("should preserve all V2 state after upgrade", async function () {
    // V2 state: balance, yield rate, pauser role
    const balance = await tokenVault.balanceOf(user1.address);
    const yieldRate = await tokenVault.getYieldRate();
    
    // Upgrade to V3
    const tokenVaultV3 = await upgrades.upgradeProxy(await tokenVault.getAddress(), TokenVaultV3);
    
    expect(await tokenVaultV3.balanceOf(user1.address)).to.equal(balance);
    expect(await tokenVaultV3.getYieldRate()).to.equal(yieldRate);
  });

  it("should allow setting withdrawal delay", async function () {
    const tokenVaultV3 = await upgrades.upgradeProxy(await tokenVault.getAddress(), TokenVaultV3);
    
    const delay = 3600; // 1 hr
    await tokenVaultV3.setWithdrawalDelay(delay);
    expect(await tokenVaultV3.getWithdrawalDelay()).to.equal(delay);
  });

  it("should handle withdrawal requests correctly", async function () {
    const tokenVaultV3 = await upgrades.upgradeProxy(await tokenVault.getAddress(), TokenVaultV3);
    await tokenVaultV3.setWithdrawalDelay(3600);
    
    const amount = ethers.parseEther("10");
    await tokenVaultV3.connect(user1).requestWithdrawal(amount);
    
    const [reqAmount, reqTime] = await tokenVaultV3.getWithdrawalRequest(user1.address);
    expect(reqAmount).to.equal(amount);
    expect(reqTime).to.be.gt(0);
  });

  it("should enforce withdrawal delay", async function () {
    const tokenVaultV3 = await upgrades.upgradeProxy(await tokenVault.getAddress(), TokenVaultV3);
    await tokenVaultV3.setWithdrawalDelay(3600);
    
    await tokenVaultV3.connect(user1).requestWithdrawal(ethers.parseEther("10"));
    
    // Try immediate execute
    await expect(
      tokenVaultV3.connect(user1).executeWithdrawal()
    ).to.be.revertedWith("Delay not met");
  });

  it("should allow emergency withdrawals", async function () {
    const tokenVaultV3 = await upgrades.upgradeProxy(await tokenVault.getAddress(), TokenVaultV3);
    
    const balance = await tokenVaultV3.balanceOf(user1.address);
    
    // Emergency withdraw logic in V3 clears balance and sends funds
    await tokenVaultV3.connect(user1).emergencyWithdraw();
    
    expect(await tokenVaultV3.balanceOf(user1.address)).to.equal(0);
    // User should have received tokens (minus fees already paid). 
    // Initial 1000 -> 100 deposit (95 credit) -> 900 held. 
    // Withdraw 95 -> 995.
    expect(await mockToken.balanceOf(user1.address)).to.equal(ethers.parseEther("995"));
  });

  it("should prevent premature withdrawal execution", async function () {
    const tokenVaultV3 = await upgrades.upgradeProxy(await tokenVault.getAddress(), TokenVaultV3);
    await tokenVaultV3.setWithdrawalDelay(3600);
    
    await tokenVaultV3.connect(user1).requestWithdrawal(ethers.parseEther("10"));
    
    // Advance time only 30m
    await ethers.provider.send("evm_increaseTime", [1800]);
    await ethers.provider.send("evm_mine");
    
    await expect(
      tokenVaultV3.connect(user1).executeWithdrawal()
    ).to.be.revertedWith("Delay not met");
  });
});
