// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {TestFhevm} from "@fhevm/forge/TestFhevm.sol";
import {FHE, euint64, ebool} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaBscConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {SmartSplit} from "../src/SmartSplit.sol";

contract Circuit is ZamaBscConfig {
    euint64[4] inputs;
    euint64 best;
    ebool covered;

    function begin(uint64[4] memory caps, uint64 price) external returns (ebool) {
        for (uint256 i; i < 4; i++) {
            inputs[i] = FHE.asEuint64(caps[i]);
            FHE.allowThis(inputs[i]);
        }
        (best, covered) = SmartSplit.level(inputs, price);
        FHE.allowThis(best);
        FHE.allowThis(covered);
        return covered;
    }

    function finish(uint64 price) external returns (euint64[4] memory) {
        return SmartSplit.allocate(inputs, price, best, covered);
    }
}

contract SmartSplitTest is TestFhevm, ZamaBscConfig {
    Circuit circuit = new Circuit();

    function check(uint64[4] memory caps, uint64 price, uint64[4] memory expected) internal {
        uint64 total;
        for (uint256 i; i < 4; i++) {
            total += caps[i];
        }
        resetHCU();
        ebool covered = circuit.begin(caps, price);
        emit log_named_uint("level HCU", lastHCU().transaction);
        emit log_named_uint("level depth", lastHCU().maxHandle);
        resetHCU();
        euint64[4] memory charges = circuit.finish(price);
        emit log_named_uint("allocation HCU", lastHCU().transaction);
        emit log_named_uint("allocation depth", lastHCU().maxHandle);
        assertEq(plaintextOf(covered), total >= price);
        for (uint256 i; i < 4; i++) {
            assertEq(plaintextOf(charges[i]), expected[i]);
        }
    }

    function testEquality() public {
        check([uint64(0), 2, 3, 5], 10, [uint64(0), 2, 3, 5]);
    }

    function testOneUnitShort() public {
        check([uint64(0), 2, 3, 5], 11, [uint64(0), 0, 0, 0]);
    }

    function testBound() public {
        uint64 m = type(uint64).max / 9;
        check([m, m, m, m], m, [m / 4 + 1, m / 4, m / 4, m / 4]);
    }

    function testRounding() public {
        check([uint64(1), 7, 8, 9], 11, [uint64(1), 4, 3, 3]);
    }

    function testShard0() public {
        shard(0);
    }

    function testShard1() public {
        shard(1);
    }

    function testShard2() public {
        shard(2);
    }

    function testShard3() public {
        shard(3);
    }

    function testShard4() public {
        shard(4);
    }

    function testShard5() public {
        shard(5);
    }

    function testShard6() public {
        shard(6);
    }

    function testShard7() public {
        shard(7);
    }

    function testShard8() public {
        shard(8);
    }

    function testShard9() public {
        shard(9);
    }

    function testShard10() public {
        shard(10);
    }

    function testShard11() public {
        shard(11);
    }

    function testShard12() public {
        shard(12);
    }

    function testShard13() public {
        shard(13);
    }

    function testShard14() public {
        shard(14);
    }

    function testShard15() public {
        shard(15);
    }

    function testShard16() public {
        shard(16);
    }

    function testShard17() public {
        shard(17);
    }

    function testShard18() public {
        shard(18);
    }

    function testShard19() public {
        shard(19);
    }

    function testShard20() public {
        shard(20);
    }

    function testShard21() public {
        shard(21);
    }

    function testShard22() public {
        shard(22);
    }

    function testShard23() public {
        shard(23);
    }

    function testShard24() public {
        shard(24);
    }

    function testShard25() public {
        shard(25);
    }

    function testShard26() public {
        shard(26);
    }

    function testShard27() public {
        shard(27);
    }

    function testShard28() public {
        shard(28);
    }

    function testShard29() public {
        shard(29);
    }

    function testShard30() public {
        shard(30);
    }

    function testShard31() public {
        shard(31);
    }

    function testShard32() public {
        shard(32);
    }

    function testShard33() public {
        shard(33);
    }

    function testShard34() public {
        shard(34);
    }

    function testShard35() public {
        shard(35);
    }

    function testShard36() public {
        shard(36);
    }

    function testShard37() public {
        shard(37);
    }

    function testShard38() public {
        shard(38);
    }

    function testShard39() public {
        shard(39);
    }

    function testShard40() public {
        shard(40);
    }

    function testShard41() public {
        shard(41);
    }

    function testShard42() public {
        shard(42);
    }

    function testShard43() public {
        shard(43);
    }

    function testShard44() public {
        shard(44);
    }

    function testShard45() public {
        shard(45);
    }

    function testShard46() public {
        shard(46);
    }

    function testShard47() public {
        shard(47);
    }

    function testShard48() public {
        shard(48);
    }

    function testShard49() public {
        shard(49);
    }

    function testShard50() public {
        shard(50);
    }

    function testShard51() public {
        shard(51);
    }

    function testShard52() public {
        shard(52);
    }

    function testShard53() public {
        shard(53);
    }

    function testShard54() public {
        shard(54);
    }

    function testShard55() public {
        shard(55);
    }

    function testShard56() public {
        shard(56);
    }

    function testShard57() public {
        shard(57);
    }

    function testShard58() public {
        shard(58);
    }

    function testShard59() public {
        shard(59);
    }

    function testShard60() public {
        shard(60);
    }

    function testShard61() public {
        shard(61);
    }

    function testShard62() public {
        shard(62);
    }

    function testShard63() public {
        shard(63);
    }

    function shard(uint256 part) internal {
        if (!vm.envOr("ALL_SPLITS", false)) {
            vm.skip(true);
            return;
        }

        // Sixteen independent runs, each with 64 small, bounded test frames.
        uint256 batch = vm.envUint("SPLIT_BATCH");
        require(batch < 16);
        uint256 indexInSuite = 64 * batch + part;
        uint256 start = 146410 * indexInSuite / 1024;
        uint256 end = 146410 * (indexInSuite + 1) / 1024;
        bytes memory data = vm.readFileBinary("cache/vectors.bin");
        for (uint256 index = start; index < end; index++) {
            uint64[4] memory caps;
            uint64[4] memory charges;
            uint256 n = index / 10;
            for (uint256 j; j < 4; j++) {
                caps[3 - j] = uint64(n % 11);
                n /= 11;
                charges[j] = uint8(data[index * 4 + j]);
            }

            uint256 snapshot = vm.snapshotState();
            check(caps, uint64(index % 10 + 1), charges);
            require(vm.revertToStateAndDelete(snapshot));
        }
    }
}
