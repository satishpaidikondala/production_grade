const { expect } = require("chai");
const { ethers, upgrades } = require("hardhat");

describe("TokenVaultV1", function () {
  let TokenVaultV1, tokenVault, mockToken;
  let owner, user1, user2;
  const depositFee = 500; // 5%

  beforeEach(async function () {
    [owner, user1, user2] = await ethers.getSigners();

    const MockERC20 = await ethers.getContractFactory("MockERC20");
    mockToken = await MockERC20.deploy("Mock", "MCK");
    await mockToken.waitForDeployment(); // Updated for Ethers v6

    TokenVaultV1 = await ethers.getContractFactory("TokenVaultV1");
    tokenVault = await upgrades.deployProxy(TokenVaultV1, [await mockToken.getAddress(), owner.address, depositFee], {
      initializer: "initialize",
      kind: "uups",
    });
    await tokenVault.waitForDeployment();

    // Mint tokens to users
    await mockToken.mint(user1.address, ethers.parseEther("1000"));
    await mockToken.mint(user2.address, ethers.parseEther("1000"));

    // Approve vault
    await mockToken.connect(user1).approve(await tokenVault.getAddress(), ethers.MaxUint256);
    await mockToken.connect(user2).approve(await tokenVault.getAddress(), ethers.MaxUint256);
  });

  it("should initialize with correct parameters", async function () {
    expect(await tokenVault.getDepositFee()).to.equal(depositFee);
    expect(await tokenVault.hasRole(await tokenVault.DEFAULT_ADMIN_ROLE(), owner.address)).to.be.true;
  });

  it("should allow deposits and update balances", async function () {
    const amount = ethers.parseEther("100");
    await tokenVault.connect(user1).deposit(amount);
    
    // Fee is 5%, so 95 should be credited
    const expectedBalance = ethers.parseEther("95");
    expect(await tokenVault.balanceOf(user1.address)).to.equal(expectedBalance);
  });

  it("should deduct deposit fee correctly", async function () {
    const amount = ethers.parseEther("1000");
    await tokenVault.connect(user1).deposit(amount);
    
    // 5% of 1000 = 50. Net = 950.
    const expectedNet = ethers.parseEther("950");
    expect(await tokenVault.balanceOf(user1.address)).to.equal(expectedNet);
    expect(await tokenVault.totalDeposits()).to.equal(expectedNet);
  });

  it("should allow withdrawals and update balances", async function () {
    const amount = ethers.parseEther("100");
    await tokenVault.connect(user1).deposit(amount); // Balance now 95
    
    const withdrawAmount = ethers.parseEther("45");
    await tokenVault.connect(user1).withdraw(withdrawAmount);
    
    const remaining = ethers.parseEther("50");
    expect(await tokenVault.balanceOf(user1.address)).to.equal(remaining);
  });

  it("should prevent withdrawal of more than balance", async function () {
    const amount = ethers.parseEther("100");
    await tokenVault.connect(user1).deposit(amount); // Balance 95
    
    await expect(
      tokenVault.connect(user1).withdraw(ethers.parseEther("100"))
    ).to.be.revertedWith("Insufficient balance");
  });

  it("should prevent reinitialization", async function () {
    await expect(
      tokenVault.initialize(await mockToken.getAddress(), owner.address, 0)
    ).to.be.reverted; // Initializable: contract is already initialized
  });
});
